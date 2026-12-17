// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHmac, randomBytes } from 'node:crypto'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { ORIGIN_ABUSE, RELAY_LOAD } from '../../protocol/src/limits.js'

// One monitor per listening server, read every second. The 90th percentile, not the peak: one garbage collection or one slow query must
// not turn the relay away for a second, while a loop that stays behind does.
export function loopDelay(server) {
  const { resolutionMs, sampleMs } = RELAY_LOAD
  const histogram = monitorEventLoopDelay({ resolution: resolutionMs })
  let delay = 0
  server.on('listening', () => {
    histogram.enable()
    const timer = setInterval(() => {
      delay = Math.max(0, histogram.percentile(90) / 1e6 - resolutionMs)
      histogram.reset()
    }, sampleMs)
    timer.unref()
    server.once('close', () => {
      clearInterval(timer)
      histogram.disable()
      histogram.reset()
      delay = 0
    })
  })
  return () => delay
}

const counts = () => ({ success: 0, refusals: 0, notFound: 0, badCredentials: 0, limited: 0 })

// Who is doing something wrong, per origin. A site's server carries every visitor from ONE origin, so by default this only REPORTS: a few
// bad accounts or a crawler chasing removed pages behind a site must never close the network to everyone, and the buckets and load
// shedding keep the relay up on their own. With `block` (a relay whose clients connect directly), an origin whose writes mostly fail also
// has its writes held back for a while; reads are never held back.
export class OriginGuard {
  #origins = new Map()
  #salt = randomBytes(32)
  counters = { ...counts(), suspects: 0, penalties: 0, blocked: 0, shedReads: 0, shedWrites: 0 }

  constructor(register, clock = () => performance.now() / 1000, { block = false } = {}) {
    this.register = register
    this.clock = clock
    this.block = block
  }

  get size() { return this.#origins.size }

  /** Seconds a write of this origin still waits (0: free). Reads never wait. */
  wait(origin) {
    const remaining = (this.#origins.get(origin)?.until ?? 0) - this.clock()
    if (remaining <= 0) return 0
    this.counters.blocked++
    return Math.ceil(remaining)
  }

  record(origin, status, invalidCredential, write = false) {
    if (status >= 500) return
    const key = invalidCredential || status === 401 ? 'badCredentials'
      : status === 404 ? 'notFound' : status === 429 ? 'limited' : status >= 400 ? 'refusals' : 'success'
    this.counters[key]++
    const now = this.clock()
    const second = Math.floor(now)
    const entry = this.#origins.get(origin) ?? { until: 0, duration: 0, reportedAt: -Infinity, samples: [], all: counts(), writes: counts() }
    this.#origins.delete(origin)
    if (this.size >= ORIGIN_ABUSE.maxOrigins) this.#origins.delete(this.#origins.keys().next().value)
    this.#origins.set(origin, entry)

    // At most one sample per second per origin, regardless of request rate.
    const { samples, all, writes } = entry
    while (samples.length && samples[0].second <= second - ORIGIN_ABUSE.windowS) {
      const expired = samples.shift()
      for (const name of Object.keys(all)) {
        all[name] -= expired.all[name]
        writes[name] -= expired.writes[name]
      }
    }
    if (samples.at(-1)?.second !== second) samples.push({ second, all: counts(), writes: counts() })
    const sample = samples.at(-1)
    sample.all[key]++
    all[key]++
    if (write) {
      sample.writes[key]++
      writes[key]++
    }

    // Rate limits alone are not evidence of abuse, especially behind a shared site.
    if (key === 'success' || key === 'limited') return
    // writes that mostly fail are told apart from a scan of reads, even when the same origin reads a lot and well
    const failingWrites = write && suspicious(writes, ORIGIN_ABUSE.penaltyErrorRatio)
    if (this.block && failingWrites && entry.until <= now) {
      entry.duration = entry.duration && now - entry.until < ORIGIN_ABUSE.repeatS
        ? Math.min(ORIGIN_ABUSE.maxPenaltyS, entry.duration * 2) : ORIGIN_ABUSE.penaltyS
      entry.until = now + entry.duration
      this.counters.penalties++
      this.#report('origin_penalty', origin, { retryAfterS: entry.duration, ...writes })
      entry.samples = []
      entry.all = counts()
      entry.writes = counts()
    } else if (now - entry.reportedAt >= ORIGIN_ABUSE.windowS && (failingWrites || suspicious(all, ORIGIN_ABUSE.minErrorRatio))) {
      entry.reportedAt = now
      this.counters.suspects++
      this.#report('origin_suspect', origin, failingWrites ? { onlyWrites: true, ...writes } : { ...all })
    }
  }

  #report(evento, origin, details) {
    this.register({ nivel: 'aviso', evento, originHash: createHmac('sha256', this.#salt).update(origin).digest('hex'), ...details })
  }
}

function suspicious(totals, minRatio) {
  const errors = totals.badCredentials + totals.notFound + totals.refusals
  if (errors < minRatio * (errors + totals.success)) return false
  return totals.badCredentials >= ORIGIN_ABUSE.badCredentials || totals.notFound >= ORIGIN_ABUSE.notFound || errors >= ORIGIN_ABUSE.refusals
}

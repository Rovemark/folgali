// One site process sends anonymous JSON reads from one address. Reserve part of the
// relay's 40 / 8 per second burst for visibility probes, media and other traffic.
// Keep only a timestamp, never a URL, credential or response.
const INTERVAL_MS = 150
const BURST = 24
const MAX_QUEUE_MS = 3000

export class ReadBudget {
  private next = -Infinity

  reserve(now: number): number | null {
    const slot = Math.max(this.next, now - (BURST - 1) * INTERVAL_MS)
    if (slot - now > MAX_QUEUE_MS) return null
    this.next = slot + INTERVAL_MS
    return Math.max(0, slot - now)
  }
}

const shared = globalThis as typeof globalThis & { __folgaliReadBudget?: ReadBudget }
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Signed GETs already have their own bucket. Writes and binary streams pass through unchanged. */
export async function navigationFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (init?.method !== 'GET') return fetch(input, init)
  const headers = new Headers(init.headers)
  if (headers.get('accept') !== 'application/json') return fetch(input, init)
  const budget = shared.__folgaliReadBudget ??= new ReadBudget()
  for (let attempt = 0; ; attempt++) {
    if (!headers.has('authorization')) {
      const delay = budget.reserve(performance.now())
      if (delay === null) return new Response(null, { status: 429, headers: { 'Retry-After': '4' } })
      if (delay) await sleep(delay)
    }
    init.signal?.throwIfAborted()
    const response = await fetch(input, init)
    if (response.status !== 429 || attempt > 0) return response
    const seconds = Number(response.headers.get('retry-after'))
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 2) return response
    await response.body?.cancel().catch(() => {})
    await sleep(seconds * 1000 + Math.random() * 200)
  }
}

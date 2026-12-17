// A process-local token bucket per Cloudflare visitor. Evict the least recently used
// entry at capacity. The origin must only accept requests through the trusted edge.
const BURST = 120
const PER_SECOND = 12
const MAX_VISITORS = 10_000

export class PageBudget {
  private readonly visitors = new Map<string, { remaining: number; time: number }>()

  waitSeconds(visitor: string, now: number): number {
    const last = this.visitors.get(visitor)
    const tokens = last ? Math.min(BURST, last.remaining + (now - last.time) * PER_SECOND / 1000) : BURST
    this.visitors.delete(visitor)
    if (this.visitors.size >= MAX_VISITORS) this.visitors.delete(this.visitors.keys().next().value!)
    this.visitors.set(visitor, { remaining: tokens >= 1 ? tokens - 1 : tokens, time: now })
    return tokens >= 1 ? 0 : Math.ceil((1 - tokens) / PER_SECOND)
  }
}

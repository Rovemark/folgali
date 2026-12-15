// Reserve capacity for interactive visits. This additional gate only applies to declared
// crawlers, never to ordinary readers. The relay still enforces its own burst for everyone.
export class CrawlBudget {
  private next = -Infinity

  waitSeconds(agent: string, now: number): number {
    if (!/bot|crawler|spider|slurp|facebookexternalhit/i.test(agent)) return 0
    // Three pages immediately, then one every three seconds per site process.
    const slot = Math.max(this.next, now - 6000)
    if (slot > now) return Math.ceil((slot - now) / 1000)
    this.next = slot + 3000
    return 0
  }
}

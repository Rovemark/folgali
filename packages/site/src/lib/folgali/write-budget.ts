// The relay sees every person of this site as ONE origin: one write bucket and one abuse score (packages/relay/src/traffic.js). So an
// account that keeps failing, or sends too fast, is held back here, alone, before it spends what everyone shares. In memory, one budget
// for every route bundle of the process.

const WINDOW_MS = 60_000
export const PERSON_WRITES = 60
export const PERSON_FAILURES = 10
const MAX_PEOPLE = 10_000

interface Log {
  writes: number[]
  failures: number[]
}

export class WriteBudget {
  private readonly people = new Map<string, Log>()

  /** Seconds this person waits before the next write; 0 means go on, and the write is counted. */
  take(person: string, now: number): number {
    const log = this.log(person, now)
    const oldest = log.failures.length >= PERSON_FAILURES ? log.failures[0] : log.writes.length >= PERSON_WRITES ? log.writes[0] : undefined
    if (oldest !== undefined) return Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000))
    log.writes.push(now)
    return 0
  }

  /** What the relay answered to a write of this person. A "wait" (429) is not a mistake of theirs. */
  answered(person: string, status: number, now: number): void {
    if (status >= 400 && status < 500 && status !== 429) this.log(person, now).failures.push(now)
  }

  private log(person: string, now: number): Log {
    const log = this.people.get(person) ?? { writes: [], failures: [] }
    const recent = (at: number) => now - at < WINDOW_MS
    log.writes = log.writes.filter(recent)
    log.failures = log.failures.filter(recent)
    this.people.delete(person)
    if (this.people.size >= MAX_PEOPLE) this.people.delete(this.people.keys().next().value!)
    this.people.set(person, log)
    return log
  }
}

const shared = globalThis as unknown as { __folgaliWrites?: WriteBudget }
export const writeBudget = (shared.__folgaliWrites ??= new WriteBudget())

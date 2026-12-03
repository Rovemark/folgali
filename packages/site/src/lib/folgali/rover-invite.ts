import 'server-only'
// The public invitation of @rover (docs/ROVER-HANDLE.md, section 5): whoever marks @rover without a rover in the Hangar gets, in the thread,
// a short invitation to create one, in the language of the site where she wrote, said in one of three ways. Behind its own server switch
// (FOLGALI_ROVER_CONVITE=sim) and with limits: once per person every 7 days, at most 6 per hour and 30 per day for the whole site. Only a
// person's own post triggers it (never @rover itself, never another bot), so it cannot loop.
import '@/lib/legacy-env'
import { after } from 'next/server'
import { currentPublisher } from './rover-ack'
import { inviteText } from './rover-replies'
import { takeInviteSlot } from './rover-queue'

type Env = Readonly<Record<string, string | undefined>>
export const INVITE_SWITCH = 'FOLGALI_ROVER_CONVITE'
export const inviteOn = (env: Env = process.env): boolean => env[INVITE_SWITCH] === 'sim'

export type InviteResult = 'publicado' | 'desligado' | 'limite' | 'falhou'

export async function inviteIfAllowed(person: string, x: { alvo: string; idioma: string }, env: Env = process.env, now = new Date()): Promise<InviteResult> {
  const publish = currentPublisher(env)
  if (!inviteOn(env) || !publish) return 'desligado'
  const slot = takeInviteSlot(person, now)
  if (!slot.ok) return 'limite'
  try {
    return (await publish({ alvo: x.alvo, texto: inviteText(x.idioma, slot.n) })) ? 'publicado' : 'falhou'
  } catch {
    return 'falhou'
  }
}

const running = new Set<Promise<unknown>>()
/** Runs after the response went out (Next `after`); outside a request (tests) it runs at once and is tracked. */
export function later(fn: () => Promise<unknown>) {
  try {
    after(fn)
  } catch {
    const p = fn().catch(() => undefined)
    running.add(p)
    void p.finally(() => running.delete(p))
  }
}
/** Tests only: waits for what `later` started. */
export const _settled = () => Promise.all([...running])

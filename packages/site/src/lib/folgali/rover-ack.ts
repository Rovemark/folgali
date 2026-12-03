import 'server-only'
// The public reply of @rover after the person's rover got the request (docs/ROVER-HANDLE.md, section 5). HONESTY FIRST: nothing public
// may say a rover received a request before the Rover Hangar app confirmed it did. So:
//   1. the reply only goes after the app confirms delivery (POST /api/rover/fila/entregues), never when the request is made, and only for
//      an @rover mention (a private question publishes nothing, ever);
//   2. the words are the rover's own: the app may send a short public text with the confirmation, written by the person's rover from the
//      public post alone; the server checks it (rover-replies.ts) and, when it does not pass or does not come, says a short default;
//   3. it sits behind a server switch, FOLGALI_ROVER_RESPOSTA_PUBLICA=sim, OFF by default, and needs @rover able to sign (rover-bot.ts).
import '@/lib/legacy-env'
import type { RoverRequest } from './rover-queue'
import { botConfigured, replyAsRover } from './rover-bot'
import { ackText, publicTextOf } from './rover-replies'

type Env = Readonly<Record<string, string | undefined>>

export const ACK_SWITCH = 'FOLGALI_ROVER_RESPOSTA_PUBLICA'
export const publicAckOn = (env: Env = process.env): boolean => env[ACK_SWITCH] === 'sim'

/** Signs and publishes, as @rover, a reply to `alvo` with `texto`. true when the relay accepted it. */
export type AckPublisher = (x: { alvo: string; texto: string }) => Promise<boolean>

let override: AckPublisher | null | undefined
/** Tests replace the publisher (null: none); undefined goes back to the real one. */
export function setAckPublisher(p: AckPublisher | null | undefined) {
  override = p
}
/** Who publishes as @rover now: the test double, or the real identity when the site has its key. */
export function currentPublisher(env: Env = process.env): AckPublisher | null {
  if (override !== undefined) return override
  return botConfigured(env) ? (x) => replyAsRover(x, env) : null
}

let turn = 0
export type PublicReply = 'propria' | 'padrao' | 'falhou'

/**
 * After the app confirmed these requests: one public reply per @rover mention, only with the switch on and a publisher. `texts` are the
 * rover's own words by request id (optional). Returns what happened per request; a failure is swallowed (the delivery already happened).
 */
export async function afterDelivery(delivered: RoverRequest[], texts: Record<string, unknown> = {}, env: Env = process.env): Promise<Record<string, PublicReply>> {
  const out: Record<string, PublicReply> = {}
  const publish = currentPublisher(env)
  if (!publicAckOn(env) || !publish) return out
  for (const p of delivered) {
    if (p.origem.tipo !== 'mencao' || !p.origem.objeto) continue
    const own = publicTextOf(texts[p.id])
    try {
      out[p.id] = (await publish({ alvo: p.origem.objeto, texto: own ?? ackText(p.idioma, turn++) })) ? (own ? 'propria' : 'padrao') : 'falhou'
    } catch {
      out[p.id] = 'falhou'
    }
  }
  return out
}

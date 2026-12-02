import 'server-only'
// The public "I sent it to your rover" from @rover (docs/ROVER-HANDLE.md, section 5). HONESTY FIRST: nothing public may say a
// rover received a request before the Rover Hangar app confirmed it did. So:
//   1. the reply only goes after the app confirms delivery (POST /api/rover/fila/entregues), never when the request is made;
//   2. it sits behind a server switch, FOLGALI_ROVER_RESPOSTA_PUBLICA=sim, OFF by default (absent, empty or anything else is off);
//   3. it needs the @rover identity able to sign on the relay (`setAckPublisher`), which does not exist yet: with the switch on and no
//      publisher, nothing is published either.
// The sentence never names the rover, the person or anything of the request: only that it went.
import '@/lib/legacy-env'
import type { RoverRequest } from './rover-queue'

type Env = Readonly<Record<string, string | undefined>>

export const ACK_SWITCH = 'FOLGALI_ROVER_RESPOSTA_PUBLICA'
export const publicAckOn = (env: Env = process.env): boolean => env[ACK_SWITCH] === 'sim'

/** The public sentence, in the language she used to ask. */
export const ACK_TEXT: Readonly<Record<string, string>> = Object.freeze({
  pt: 'Mandei pro seu rover.',
  en: 'Sent it to your rover.',
  es: 'Se lo pasé a tu rover.',
  fr: 'Transmis à ton rover.',
  de: 'Ist an deinen Rover gegangen.',
  it: "L'ho passato al tuo rover.",
  nl: 'Doorgestuurd naar je rover.',
  zh: '已转给你的 rover。',
  ja: 'あなたの rover に渡しました。',
  ko: '당신의 rover에게 전달했어요.',
  ru: 'Передал твоему rover.',
  ar: 'أرسلته إلى rover الخاص بك.',
})
export const ackText = (lang: string) => ACK_TEXT[lang] ?? ACK_TEXT.pt

/** Signs and publishes, as @rover, a reply to `alvo` with `texto`. true when the relay accepted it. */
export type AckPublisher = (x: { alvo: string; texto: string }) => Promise<boolean>

let publisher: AckPublisher | null = null
/** Plugged in when the @rover identity exists on the relay (and in tests). null takes it out. */
export function setAckPublisher(p: AckPublisher | null) {
  publisher = p
}

/**
 * After the app confirmed these requests: one public reply per @rover mention, only with the switch on and a publisher. Returns how
 * many went. A failure is swallowed: the delivery already happened, and the reply is a courtesy, not a record.
 */
export async function afterDelivery(delivered: RoverRequest[], env: Env = process.env): Promise<number> {
  if (!publicAckOn(env) || !publisher) return 0
  let n = 0
  for (const p of delivered) {
    if (p.origem.tipo !== 'mencao' || !p.origem.objeto) continue
    try {
      if (await publisher({ alvo: p.origem.objeto, texto: ackText(p.idioma) })) n++
    } catch {
      /* the courtesy failed; the request is delivered all the same */
    }
  }
  return n
}

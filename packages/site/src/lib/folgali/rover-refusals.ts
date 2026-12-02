import 'server-only'
// The person's refusals of the @rover queue, the same for the private question and for the mention inside a post.
import { answer } from './api'
import type { EnqueueResult } from './rover-queue'

const TEXTS: Record<string, { status: number; message: string }> = {
  sem_rover: { status: 409, message: 'Você ainda não tem um rover no Rover Hangar ligado à folgali.' },
  rover_invalido: { status: 400, message: 'Escolha um dos seus rovers.' },
  limite_diario: { status: 429, message: 'Você chegou ao limite de pedidos ao rover de hoje.' },
  abertos_demais: { status: 429, message: 'Você já tem muitos pedidos esperando o rover.' },
  texto: { status: 400, message: 'Escreva o pedido (até 1500 caracteres).' },
}

export function refuseEnqueue(r: Extract<EnqueueResult, { ok: false }>) {
  const t = TEXTS[r.code]
  const res = answer({ erro: { codigo: r.code, mensagem: t.message, ...(r.retryAfterS ? { tenteEmS: r.retryAfterS } : {}) } }, t.status)
  if (r.retryAfterS) res.headers.set('retry-after', String(r.retryAfterS))
  return res
}

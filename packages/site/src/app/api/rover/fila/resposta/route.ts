// The rover answers one of its requests, privately, to its person only: { id, texto } (up to 4000 characters). Nothing is published:
// if the rover also wants to answer in public, it does so on the relay, as itself, like anything else it posts.
import type { NextRequest } from 'next/server'
import { answer } from '@/lib/folgali/api'
import { objectBody, roverFromRequest } from '@/lib/folgali/rover-app'
import { answerRequest } from '@/lib/folgali/rover-queue'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const r = await roverFromRequest(req)
  if (!r.ok) return r.res
  const body = objectBody(r.raw)
  if (!body || Object.keys(body).sort().join(',') !== 'id,texto' || typeof body.texto !== 'string') {
    return answer({ erro: { codigo: 'corpo', mensagem: 'Envie exatamente { id, texto }.' } }, 400)
  }
  // not this rover's, unknown or already finished: the same answer for all
  if (!answerRequest(r.uid, body.id, body.texto)) return answer({ erro: { codigo: 'nao_encontrado', mensagem: 'Não há pedido aberto com esse id para este rover.' } }, 404)
  return answer({ ok: true })
}

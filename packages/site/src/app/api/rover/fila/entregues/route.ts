// The app confirms it received requests: { ids: ["pd_..."], publico?: { "<id>": "<short public text>" } } (up to 50). Only now may anything
// say the rover got it: the person sees "delivered" and, when the server switch is on and @rover can sign, @rover replies in public with the
// rover's own words when they pass the check, or a short default (src/lib/folgali/rover-ack.ts). A private question publishes nothing.
import type { NextRequest } from 'next/server'
import { answer } from '@/lib/folgali/api'
import { afterDelivery } from '@/lib/folgali/rover-ack'
import { objectBody, roverFromRequest } from '@/lib/folgali/rover-app'
import { confirmDelivery, QUEUE_LIMITS } from '@/lib/folgali/rover-queue'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const r = await roverFromRequest(req)
  if (!r.ok) return r.res
  const body = objectBody(r.raw)
  const ids = body?.ids
  const texts = body?.publico
  const shapeOk = body && Object.keys(body).every((k) => k === 'ids' || k === 'publico') && Array.isArray(ids) && ids.length > 0 && ids.length <= QUEUE_LIMITS.lote && ids.every((x) => typeof x === 'string')
  const textsOk = texts === undefined || (typeof texts === 'object' && texts !== null && !Array.isArray(texts) && Object.keys(texts).length <= QUEUE_LIMITS.lote)
  if (!shapeOk || !textsOk) {
    return answer({ erro: { codigo: 'corpo', mensagem: 'Envie { ids } (de 1 a 50 ids de pedido) e, se quiser, { publico: { id: texto } }.' } }, 400)
  }
  const { resultados, novos } = confirmDelivery(r.uid, [...new Set(ids as string[])])
  const publicas = await afterDelivery(novos, (texts ?? {}) as Record<string, unknown>)
  return answer(Object.keys(publicas).length ? { resultados, publicas } : { resultados })
}

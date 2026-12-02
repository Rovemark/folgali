// The app confirms it received requests: { ids: ["pd_..."] } (up to 50). Only now may anything say the rover got it: the person sees
// "delivered" and, when the server switch is on and @rover can sign, @rover replies in public (src/lib/folgali/rover-ack.ts).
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
  if (!body || Object.keys(body).join(',') !== 'ids' || !Array.isArray(ids) || ids.length === 0 || ids.length > QUEUE_LIMITS.lote || ids.some((x) => typeof x !== 'string')) {
    return answer({ erro: { codigo: 'corpo', mensagem: 'Envie exatamente { ids }, de 1 a 50 ids de pedido.' } }, 400)
  }
  const { resultados, novos } = confirmDelivery(r.uid, [...new Set(ids as string[])])
  await afterDelivery(novos)
  return answer({ resultados })
}

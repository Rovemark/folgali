// The person cancels one of her own @rover requests that the rover has not answered yet.
import type { NextRequest } from 'next/server'
import { NOT_READY, SIGNED_OUT, answer, isFailure, jsonBody, refuse } from '@/lib/folgali/api'
import { issuersReady } from '@/lib/folgali/issuers'
import { cancelRequest } from '@/lib/folgali/rover-queue'
import { accessFromRequest } from '@/lib/folgali/session'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!issuersReady()) return refuse(NOT_READY)
  const body = await jsonBody(req, 1_024)
  if (isFailure(body)) return refuse(body)
  const who = await accessFromRequest(req)
  if (!who) return refuse(SIGNED_OUT)
  // unknown, someone else's and already finished answer the same: nothing to cancel
  if (!cancelRequest(who.pessoa, body.id)) return refuse({ status: 404, code: 'nao_encontrado', message: 'Não há pedido aberto com esse id.' })
  return answer({ ok: true })
}

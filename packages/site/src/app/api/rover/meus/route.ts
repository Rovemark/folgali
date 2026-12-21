// The signed-in person's own rovers for @rover (src/lib/folgali/rover-queue.ts): which of her Rover Hangar rovers can receive and
// which one receives by default. Only for her, from her session; never cached, never on a public page.
import type { NextRequest } from 'next/server'
import { NOT_READY, SIGNED_OUT, answer, refuse } from '@/lib/folgali/api'
import { issuersReady } from '@/lib/folgali/issuers'
import { roverFace } from '@/lib/folgali/rover-context'
import { defaultRover, roversOf } from '@/lib/folgali/rover-queue'
import { accessFromRequest } from '@/lib/folgali/session'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!issuersReady()) return refuse(NOT_READY)
  const who = await accessFromRequest(req)
  if (!who) return refuse(SIGNED_OUT)
  const rovers = await Promise.all(
    roversOf(who.pessoa).map(async (r) => {
      const rosto = await roverFace(r.id)
      return { uid: r.id, handle: r.handle ?? null, nome: r.nome, ...(rosto ? { rosto } : {}) }
    }),
  )
  return answer({ rovers, padrao: defaultRover(who.pessoa)?.id ?? null })
}

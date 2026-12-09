// Account Center: the Rovemark account was deleted. Deletes everything that belongs to the person here: sessions, what they connected and the @rover requests.
import type { NextRequest } from 'next/server'
import { deletePerson } from '@/lib/folgali/vault'
import { deletePersonRequests } from '@/lib/folgali/rover-queue'
import { signedBody, reply } from '@/lib/folgali/central'
import { isPerson } from '@/lib/folgali/login'
import { eraseGalleryAccount } from '@/lib/folgali/gallery-bridge'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const r = await signedBody(req)
  if (!r.ok) return r.res
  if (!isPerson(r.corpo.pessoa)) return reply({ ok: false, error: 'pessoa_invalida' }, 400)
  deletePerson(r.corpo.pessoa)
  // and what she asked her rovers through @rover (the private queue, src/lib/folgali/rover-queue.ts)
  deletePersonRequests(r.corpo.pessoa)
  if (!await eraseGalleryAccount(r.corpo.pessoa)) return reply({ ok: false, error: 'galeria_indisponivel' }, 503)
  return reply({ ok: true })
}

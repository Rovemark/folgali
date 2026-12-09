import type { NextRequest } from 'next/server'
import { answer } from '@/lib/folgali/api'
import { roverGallery } from '@/lib/folgali/rover-gallery'

export const dynamic = 'force-dynamic'
type Params = { params: Promise<{ uid: string; foto?: string[] }> }
const missing = () => answer({ erro: { codigo: 'nao_encontrado' } }, 404)

export async function GET(req: NextRequest, { params }: Params) {
  const { uid, foto = [] } = await params
  if (foto.length > 1) return missing()
  return roverGallery(req, uid, foto[0], foto.length ? 'show' : 'list')
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { uid, foto } = await params
  return foto?.length ? missing() : roverGallery(req, uid, undefined, 'put')
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { uid, foto = [] } = await params
  return foto.length === 1 ? roverGallery(req, uid, foto[0], 'remove') : missing()
}

import { versaoVisualColecao } from '@/lib/colecao-visual'
import { isUid } from '@/lib/domain/ids'
import { getNetwork } from '@/lib/get-network'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params
  const headers = { 'cache-control': 'no-store' }
  const v2 = versaoVisualColecao(request.url)
  const vazio = v2 ? { pecas: [], visual: [] } : { pecas: [] }
  if (!isUid(uid)) return Response.json(vazio, { status: 404, headers })
  const { cliente } = getNetwork()
  const colecao = await (v2 ? cliente.colecaoVisual?.(uid) : cliente.colecao?.(uid))?.catch(() => null)
  return Response.json(colecao ?? vazio, { headers })
}

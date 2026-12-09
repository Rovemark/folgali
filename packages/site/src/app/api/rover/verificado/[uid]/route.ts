import { publicRoverVerified } from '@/lib/folgali/rover-badge'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params
  return Response.json({ verificado: await publicRoverVerified(uid) }, { headers: { 'cache-control': 'no-store' } })
}

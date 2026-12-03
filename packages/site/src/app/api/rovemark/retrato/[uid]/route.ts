import { isUid } from '@/lib/domain/ids'
import { getNetwork } from '@/lib/get-network'
import { configLogin } from '@/lib/folgali/login'
import { accountPortraitPath } from '@/lib/folgali/vault'

const notFound = () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
const MAX_JPEG_BYTES = 256 * 1024

export async function GET(_req: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params
  if (!isUid(uid)) return notFound()
  const login = configLogin()
  const path = accountPortraitPath(uid)
  if (!login || !path) return notFound()

  try {
    const profile = await getNetwork().cliente.getRover(uid)
    if (profile.uid !== uid || profile.especie !== 'pessoa' || profile.rosto.retratoConta !== uid || profile.retratoImagem) return notFound()

    // The opaque path comes only from the scoped Rovemark API. The browser sees our route and no cross-product photo identifier.
    const photo = await fetch(new URL(path, login.api), { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(4000) })
    const length = Number(photo.headers.get('content-length'))
    if (!photo.ok || photo.headers.get('content-type') !== 'image/jpeg' || !Number.isSafeInteger(length) || length <= 0 || length > MAX_JPEG_BYTES || !photo.body) {
      await photo.body?.cancel()
      return notFound()
    }
    return new Response(photo.body, {
      headers: {
        'content-type': 'image/jpeg', 'content-length': String(length), 'cache-control': 'no-store',
        'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox",
      },
    })
  } catch {
    return notFound()
  }
}

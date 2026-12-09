export const dynamic = 'force-dynamic'

export function GET() {
  const headers = new Headers({ 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store' })
  const revision = process.env.NEXT_PUBLIC_FOLGALI_RELEASE_SHA
  if (revision && /^[a-f0-9]{40}$/.test(revision)) headers.set('x-folgali-revision', revision)
  return new Response('ok', { headers })
}

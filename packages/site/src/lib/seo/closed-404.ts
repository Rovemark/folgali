// Check the real community or topic response before the page starts streaming.
import '@/lib/legacy-env'
import type { NextRequest } from 'next/server'
import { renderCredentialFromRequest } from '@/lib/person/signed-reads'

/** A private read must be confirmed by the relay before the page starts streaming. */
export async function missingOnRelay(req: NextRequest, read: string): Promise<boolean> {
  if (process.env.FOLGALI_CLIENT !== 'http') return false
  const base = process.env.FOLGALI_RELAY_URL?.replace(/\/+$/, '')
  if (!base) return false
  try {
    const auth = await renderCredentialFromRequest(req, read)
    const probe = async (authorization?: string) => {
      const r = await fetch(`${base}${read}`, {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2500), ...(authorization ? { headers: { authorization } } : {}),
      })
      await r.body?.cancel().catch(() => {})
      return r.status
    }
    const status = await probe(auth)
    if (auth && status === 401) return (await probe()) === 404
    if (auth && status === 403) return true
    return status === 404
  } catch {
    return false
  }
}

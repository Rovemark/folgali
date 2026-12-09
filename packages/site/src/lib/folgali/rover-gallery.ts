import 'server-only'
import type { NextRequest } from 'next/server'
import { urlBase } from '@/lib/site'
import { answer, bodyUpTo, refuse, MINOR } from './api'
import { issuersReady, personFromRovemark, IssuerFailure } from './issuers'
import { BENEFITS } from './plan-benefits'
import { readPlanEntitlement } from './plan-benefits-server'
import { accessFromRequest, currentAccess } from './session'
import { consentOf, hangarRoversOwnedBy } from './vault'
import { galleryAccount, galleryOwner, galleryToken, GALLERY_PATH, validGalleryToken } from './gallery-bridge'

export const galleryEnabled = () => process.env.FOLGALI_PRIVATE_ROVER_GALLERY === 'sim' && validGalleryToken()
const UID = /^rvr_[A-Za-z0-9_-]{22}$/
const HASH = /^[a-f0-9]{64}$/
const LIMIT_BYTES = 1048576
const missing = () => answer({ erro: { codigo: 'nao_encontrado' } }, 404)
const unavailable = () => answer({ erro: { codigo: 'indisponivel' } }, 503)
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const owns = (person: string, uid: string) => hangarRoversOwnedBy(person).some((rover) => rover.id === uid)

export async function currentGalleryRovers() {
  if (!galleryEnabled()) return null
  const ready = issuersReady()
  const access = await currentAccess()
  if (!ready || !access || !consentOf(access.pessoa)) return null
  try {
    await personFromRovemark(ready.login, access.pessoa, access.at)
  } catch {
    return null
  }
  return hangarRoversOwnedBy(access.pessoa)
}

type Op = 'list' | 'show' | 'put' | 'remove'

export async function roverGallery(req: NextRequest, uid: string, photo: string | undefined, op: Op) {
  if (!galleryEnabled() || !UID.test(uid) || (photo !== undefined && !HASH.test(photo))) return missing()
  const write = op === 'put' || op === 'remove'
  const origin = req.headers.get('origin')
  if (write && origin !== null && origin !== new URL(urlBase()).origin) return missing()
  const ready = issuersReady()
  const who = await accessFromRequest(req)
  if (!ready || !who || !consentOf(who.pessoa) || !owns(who.pessoa, uid)) return missing()
  try {
    const age = await personFromRovemark(ready.login, who.pessoa, who.at)
    if (op === 'put' && age.adult !== true) return refuse(MINOR)
    const bytes = op === 'put' ? await bodyUpTo(req, LIMIT_BYTES) : undefined
    if (bytes === null) return answer({ erro: { codigo: 'imagem_grande' } }, 413)
    if (bytes?.length === 0) return answer({ erro: { codigo: 'imagem_invalida' } }, 400)
    const entitlement = op === 'list' || op === 'put' ? await readPlanEntitlement(who, ready.login) : null
    if (entitlement?.status === 'revoked') return missing()
    if (op === 'put' && entitlement?.status !== 'confirmed') return unavailable()
    const limit = entitlement?.status === 'confirmed' ? BENEFITS[entitlement.plan].photos : undefined
    const before = req.nextUrl.searchParams.get('antes')
    if (op === 'list' && before !== null && !/^[1-9]\d{0,8}$/.test(before)) return answer({ erro: { codigo: 'esquema' } }, 400)
    // Recheck the signed list after the upstream reads. A rover moved to a different person gets a different album namespace.
    if (!owns(who.pessoa, uid)) return missing()
    const path = `${GALLERY_PATH}/${uid}${photo ? '/' + photo : ''}${op === 'list' && before ? '?antes=' + before : ''}`
    const r = await fetch(ready.relay + path, {
      method: op === 'remove' ? 'DELETE' : op === 'put' ? 'PUT' : 'GET',
      headers: {
        authorization: 'Bearer ' + galleryToken(),
        'x-folgali-galeria-titular': galleryOwner(uid, who.pessoa),
        ...(op === 'put' ? {
          'content-type': 'application/octet-stream', 'x-folgali-galeria-cota': limit === null ? 'ilimitado' : String(limit),
          'x-folgali-galeria-conta': galleryAccount(who.pessoa),
        } : {}),
      },
      body: bytes as BodyInit | undefined,
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000),
    })
    if (r.status === 404) return missing()
    if (op === 'show' && r.ok) {
      const type = r.headers.get('content-type') ?? ''
      if (!imageTypes.has(type) || !r.body) return missing()
      return new Response(r.body, { headers: {
        'content-type': type, 'cache-control': 'private, no-store', 'content-security-policy': "default-src 'none'; sandbox",
        'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin',
      } })
    }
    const data = await r.json().catch(() => null)
    if (!data) return unavailable()
    return answer(op === 'list' && r.ok ? { ...data, limite: limit ?? null, planoConfirmado: limit !== undefined } : data, r.status)
  } catch (error) {
    if (error instanceof IssuerFailure && (error.failure.status === 401 || error.failure.status === 403)) return missing()
    return unavailable()
  }
}

import 'server-only'
import { isUid } from '@/lib/domain/ids'
import { issuersReady } from './issuers'
import { BENEFITS } from './plan-benefits'
import { readPlanEntitlement } from './plan-benefits-server'
import { accessForSession, type PersonAccess } from './session'
import type { ConfigLogin } from './login'
import { roverBadgePreference } from './vault'

export const roverBadgeEnabled = () => process.env.FOLGALI_PUBLIC_ROVER_BADGE === 'sim'

async function publicRover(relay: string, uid: string) {
  const res = await fetch(`${relay}/v1/rovers/${uid}`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2000) })
  if (!res.ok) return null
  const p = await res.json()
  return p?.uid === uid && p.especie === 'rover' && p.listado === true && p.grafo === 'publico'
    && typeof p.emissor === 'string' && typeof p.chave === 'string' && typeof p.handle === 'string'
    ? { emissor: p.emissor, chave: p.chave, handle: p.handle } : null
}

/** Like Collection: opt-in, public listed rover only, live authorization, then re-check identity before projecting. */
async function projectBenefit<T>(uid: string, read: (access: PersonAccess, login: ConfigLogin,
  rover: { emissor: string; chave: string; handle: string }) => Promise<T | null>): Promise<T | null> {
  if (!roverBadgeEnabled() || !isUid(uid)) return null
  const preference = roverBadgePreference(uid)
  const ready = issuersReady()
  if (!preference || !ready) return null
  try {
    const initial = await publicRover(ready.relay, uid)
    if (!initial) return null
    const access = await accessForSession(preference.sid, ready.login)
    if (!access || access.pessoa !== preference.pessoa) return null
    const projected = await read(access, ready.login, initial)
    if (projected === null) return null
    const live = await publicRover(ready.relay, uid)
    const current = roverBadgePreference(uid)
    if (!live || live.chave !== initial.chave || live.emissor !== initial.emissor || live.handle !== initial.handle
      || !current || current.pessoa !== preference.pessoa || current.sid !== preference.sid || current.ligadoEm !== preference.ligadoEm) return null
    return projected
  } catch {
    return null
  }
}

export function publicRoverBadge(uid: string) {
  return projectBenefit(uid, async (access, login) => {
    const grant = await readPlanEntitlement(access, login)
    return grant.status === 'confirmed' ? BENEFITS[grant.plan].badge : null
  })
}

export async function publicRoverVerified(uid: string): Promise<boolean> {
  return (await projectBenefit(uid, async (access, login, rover) => {
    const r = await fetch(login.api + '/api/auth/app/folgali/verification', {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2500),
      headers: { authorization: 'Bearer ' + access.at, 'content-type': 'application/json' },
      body: JSON.stringify({ uid, ...rover }),
    })
    if (!r.ok) return null
    const j = await r.json()
    return j?.ok === true && j.pessoa === access.pessoa && j.verificado === true ? true : null
  })) === true
}

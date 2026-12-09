import 'server-only'
import { configLogin, type ConfigLogin } from './login'
import { parsePlan, type Plan } from './plan-benefits'
import type { PersonAccess } from './session'

export type PlanEntitlement =
  | { status: 'confirmed'; plan: Plan }
  | { status: 'revoked' | 'unavailable' }

/** Resolve the account's current right without persisting the grant or sharing the access token with the browser. */
export async function readPlanEntitlement(
  access: PersonAccess, config: ConfigLogin | null = configLogin(), fetchFn: typeof fetch = fetch,
): Promise<PlanEntitlement> {
  if (!config) return { status: 'unavailable' }
  try {
    const response = await fetchFn(config.api + '/api/auth/app/folgali/benefits', {
      headers: { authorization: `Bearer ${access.at}`, accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4000),
    })
    if (response.status === 401 || response.status === 403) return { status: 'revoked' }
    if (!response.ok) return { status: 'unavailable' }
    const data = await response.json()
    const plan = parsePlan(data?.plano)
    return data?.ok === true && data.pessoa === access.pessoa && plan
      ? { status: 'confirmed', plan }
      : { status: 'unavailable' }
  } catch {
    return { status: 'unavailable' }
  }
}

// Private preview. Tier identifiers come from Rovemark's versioned
// server/hangar-planos.json. The account grant is read separately.
// Appearance and capacity follow section 5 of the Hangar plan. Its old Rovs
// row is superseded by section 0. Neither establishes a billing grant here.
export const PLANS = ['gratis', 'plus', 'pro', 'max'] as const
export type Plan = (typeof PLANS)[number]

type Benefits = Readonly<{
  badge: 'Plus' | 'Pro' | 'Max' | null
  collection: number
  photos: number | null
  poses: { included: number; additional: number | 'all' }
  earlyAccessHours: number
}>

export const BENEFITS: Readonly<Record<Plan, Benefits>> = {
  gratis: { badge: null, collection: 0, photos: 6, poses: { included: 3, additional: 0 }, earlyAccessHours: 0 },
  plus: { badge: 'Plus', collection: 2, photos: 30, poses: { included: 3, additional: 5 }, earlyAccessHours: 0 },
  pro: { badge: 'Pro', collection: 4, photos: 100, poses: { included: 3, additional: 10 }, earlyAccessHours: 24 },
  max: { badge: 'Max', collection: 6, photos: null, poses: { included: 3, additional: 'all' }, earlyAccessHours: 24 },
}

/** The URL only selects a comparison column. It never changes the account. */
export function previewPlan(input: unknown): Plan {
  return parsePlan(input) ?? 'gratis'
}

export function parsePlan(input: unknown): Plan | null {
  return PLANS.find((plan) => plan === input) ?? null
}

/** Decisions for this contract, after the account's tier has been authenticated. */
export function remainingGallerySlots(plan: Plan, used: number): number | null {
  if (!Number.isSafeInteger(used) || used < 0) return 0
  const max = BENEFITS[plan].photos
  return max === null ? null : Math.max(0, max - used)
}

export function remainingSeasonPieces(plan: Plan, granted: number): number {
  if (!Number.isSafeInteger(granted) || granted < 0) return 0
  return Math.max(0, BENEFITS[plan].collection - granted)
}

/** The catalog must supply a stable zero-based position. Its first three poses are free. */
export function canUsePose(plan: Plan, position: number): boolean {
  if (!Number.isSafeInteger(position) || position < 0) return false
  const { included, additional } = BENEFITS[plan].poses
  return additional === 'all' || position < included + additional
}

/** The caller supplies the server clock and the window from the catalogue. */
export function canAccessDrop(plan: Plan, { publicAt, closesAt }: { publicAt: number; closesAt: number }, now: number): boolean {
  return Number.isSafeInteger(publicAt) && Number.isSafeInteger(closesAt) && Number.isSafeInteger(now)
    && publicAt >= 0 && closesAt > publicAt && now >= 0
    && now >= publicAt - BENEFITS[plan].earlyAccessHours * 3_600_000 && now < closesAt
}

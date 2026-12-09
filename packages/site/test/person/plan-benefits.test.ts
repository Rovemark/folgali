import { describe, expect, it } from 'vitest'
import { BENEFITS, PLANS, canAccessDrop, canUsePose, previewPlan, remainingGallerySlots, remainingSeasonPieces } from '@/lib/folgali/plan-benefits'
import { ACCESSORIES } from '@/lib/rover/engine'
import { sanitizeSpec } from '@/lib/sanitize'

describe('private plan preview', () => {
  it('compares the four defined appearance and capacity tiers', () => {
    expect(PLANS.map((plan) => BENEFITS[plan].photos)).toEqual([6, 30, 100, null])
    expect(PLANS.map((plan) => BENEFITS[plan].earlyAccessHours)).toEqual([0, 0, 24, 24])
    expect(PLANS.map((plan) => BENEFITS[plan].badge)).toEqual([null, 'Plus', 'Pro', 'Max'])
    expect(PLANS.map((plan) => BENEFITS[plan].collection)).toEqual([0, 2, 4, 6])
  })

  it('only accepts canonical preview choices and carries no grant, price or ordering fields', () => {
    expect(PLANS.map(previewPlan)).toEqual(PLANS)
    for (const input of ['pessoal', 'business', ['max', 'plus'], 'MAX', undefined]) expect(previewPlan(input)).toBe('gratis')
    for (const plan of PLANS) {
      expect(Object.keys(BENEFITS[plan]).sort()).toEqual(['badge', 'collection', 'earlyAccessHours', 'photos', 'poses'])
    }
  })

  it.each([['gratis', 6, 0, 3], ['plus', 30, 2, 8], ['pro', 100, 4, 13], ['max', null, 6, null]] as const)(
    '%s applies the gallery, season and pose limits at the boundary', (plan, photos, pieces, poses) => {
      expect(remainingGallerySlots(plan, 0)).toBe(photos)
      expect(remainingSeasonPieces(plan, 0)).toBe(pieces)
      expect(remainingSeasonPieces(plan, pieces)).toBe(0)
      expect(remainingSeasonPieces(plan, pieces + 7)).toBe(0)
      expect(remainingGallerySlots(plan, (photos ?? 999) + 1)).toBe(photos === null ? null : 0)
      if (photos) expect(remainingGallerySlots(plan, photos - 1)).toBe(1)
      expect(canUsePose(plan, 2)).toBe(true)
      expect(canUsePose(plan, (poses ?? 50) - 1)).toBe(true)
      expect(canUsePose(plan, poses ?? 50)).toBe(poses === null)
      expect(canUsePose(plan, -1)).toBe(false)
    },
  )

  it('applies the synthetic UTC calendar at the early, public and exclusive closing boundaries', () => {
    const day = 86_400_000
    const publicAt = Date.UTC(2030, 2, 1, 16)
    const closesAt = Date.UTC(2030, 2, 8, 16)
    const drop = { publicAt, closesAt }
    let serverNow = publicAt - day - 1
    const allowed = (plan: (typeof PLANS)[number]) => canAccessDrop(plan, drop, serverNow)
    for (const plan of PLANS) {
      serverNow = publicAt - day - 1
      expect(allowed(plan)).toBe(false)
      serverNow++
      expect(allowed(plan)).toBe(plan === 'pro' || plan === 'max')
      serverNow = publicAt
      expect(allowed(plan)).toBe(true)
      serverNow = closesAt - 1
      expect(allowed(plan)).toBe(true)
      serverNow++
      expect(allowed(plan)).toBe(false)
    }
    expect(canAccessDrop('max', { ...drop, publicAt: NaN }, publicAt)).toBe(false)
    expect(canAccessDrop('max', { ...drop, closesAt: publicAt }, publicAt)).toBe(false)
    expect(canAccessDrop('max', drop, NaN)).toBe(false)
  })

  it('keeps every original accessory available and the existing three-piece equipment limit', () => {
    for (const item of ['touca', 'bone', 'chapeu', 'fone', 'coroa', 'broto', 'laco', 'oculos', 'cachecol', 'bandana', 'gravata', 'mochila', 'caneca']) {
      expect(ACCESSORIES).toHaveProperty(item)
      expect(sanitizeSpec({ corpo: 'seixo', acessorios: [item] }, 'rover-fixture').acessorios).toEqual([item])
    }
    expect(sanitizeSpec({ corpo: 'seixo', acessorios: ['bone', 'caneca', 'mochila', 'oculos'] }, 'rover-fixture').acessorios).toEqual(['bone', 'caneca', 'mochila'])
  })
})

import { lifetimePrices, lifetimeSale } from '../lib/lifetime-pricing'

export const LTD_OFFER = {
  path: '/ltd',
  discountPercent: 40,
  // The community price first ended at the end of 7 Dec; on 2026-12-09 the user extended it
  // two weeks, to the end of 23 Dec. The promotion code expires at the same instant: an
  // expired Stripe code can't be extended, so a new KENMOO2026 code (expires_at
  // 2026-12-24 08:00 UTC) replaced it. The base prices don't rise then: that step was
  // called off on 2026-11-30 (lifetime-pricing.ts).
  endsAt: '2026-12-24T00:00:00-08:00',
  // Both live in Stripe: the coupon (40% once, license products only) and the
  // promotion code applied at checkout. Checkout refuses a coupon whose percent
  // differs, so a new discount level needs a new coupon and code.
  couponId: 'KENMOO2026',
  promotionCode: 'KENMOO2026',
  affiliateCode: 'kenmoo',
  communityUrl: 'https://www.facebook.com/groups/softwarelifetimedealsappsumosaasltdkenmoo',
  communityIcon: '/ltd/kenmoo.png',
} as const

// Prices come from the lifetime schedule (`ltdPlansAt`).
const LTD_PLAN_DETAILS = [
  {
    key: 'standard',
    name: 'Standard',
    description: 'Full desktop features on 2 computers with 1 year of updates.',
    devices: '2 devices',
    deviceCount: 2,
    updates: '1 year of free updates',
    bonusPoints: '50,000 Cloud points',
  },
  {
    key: 'premium',
    name: 'Premium',
    description:
      'Full desktop features on up to 3 computers with lifetime updates.',
    devices: '3 devices',
    deviceCount: 3,
    updates: 'Lifetime free updates',
    bonusPoints: '150,000 Cloud points',
  },
  {
    key: 'teams',
    name: 'Teams',
    description:
      '5 individual accounts, 1 computer per seat, with lifetime updates.',
    // One computer per Seat, so the per-computer price is the per-seat price.
    devices: '5 seats, one computer each',
    deviceCount: 5,
    updates: 'Lifetime free updates',
    bonusPoints: '250,000 Cloud points',
  },
] as const

export type LtdPlan = (typeof LTD_PLAN_DETAILS)[number] & {
  originalCents: number
  priceId: string
}
export type LtdPlanKey = LtdPlan['key']

/** The plans with the prices on sale at `now`. */
export function ltdPlansAt(now = Date.now()): LtdPlan[] {
  const prices = lifetimePrices(now)
  return LTD_PLAN_DETAILS.map(plan => ({
    ...plan,
    originalCents: prices[plan.key].cents,
    priceId: prices[plan.key].id,
  }))
}

export function getLtdPlan(key: unknown, now = Date.now()): LtdPlan | undefined {
  return ltdPlansAt(now).find(plan => plan.key === key)
}

export function isLtdOfferEligible(affiliateCode: unknown, now = Date.now()): boolean {
  return affiliateCode === LTD_OFFER.affiliateCode && now < Date.parse(LTD_OFFER.endsAt)
}

/** The percent taken off at `now`: the community's, else a running sale's, else 0. */
export function ltdDiscountPercent(affiliateCode: unknown, now = Date.now()): number {
  if (isLtdOfferEligible(affiliateCode, now)) return LTD_OFFER.discountPercent
  return lifetimeSale(now)?.percentOff ?? 0
}

export function ltdPriceCents(plan: LtdPlan, affiliateCode?: unknown, now = Date.now()): number {
  return Math.round(plan.originalCents * (100 - ltdDiscountPercent(affiliateCode, now)) / 100)
}

export function formatUsd(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2,
  }).format(cents / 100)
}

export function ltdLoginUrl(plan: LtdPlan, affiliateCode?: string): string {
  const params = new URLSearchParams({ plan: plan.key })
  if (affiliateCode) params.set('via', affiliateCode)
  return `/login?returnUrl=${encodeURIComponent(`${LTD_OFFER.path}?${params}`)}`
}

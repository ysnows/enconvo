// What a Checkout through an Affiliate's link gets applied (ADR 0090), as the pricing section
// says it: the server works it out from Stripe (`affiliateOffer`), the page words it.

export interface AffiliateOffer {
    /** The code as Stripe spells it, such as `KENMOO2026`, or `""` for an automatic Friend discount. */
    code: string
    /** `'friend'` for the automatic Referral 2.0 first-purchase Friend discount; `'promo'` (default) for a linked Stripe promo code. */
    kind?: 'promo' | 'friend'
    /** Referrer display name when known (e.g. "Minh"). */
    referrerName?: string | null
    /** Attribution window in days (e.g. 90). */
    windowDays?: number
    percentOff: number | null
    /** In USD cents. */
    amountOff: number | null
    /** For Cloud plans: Stripe's `once`, `repeating` (for `months`) or `forever`. */
    duration: 'once' | 'repeating' | 'forever'
    months: number | null
    /** The plans it covers, in the pricing section's order; every plan when `allPlans`. */
    plans: string[]
    allPlans: boolean
    /** Whether it covers a Cloud plan, whose renewals `duration` limits. */
    cloud: boolean
    /** The order minimum in USD cents. */
    minimum: number | null
    /**
     * Codex R2 #17: both referral candidates when a visitor has both a linked promo code AND
     * Friend first-purchase eligibility, so each plan card picks its own best offer identically
     * to Checkout rather than collapsing all plans using Standard.
     */
    candidates?: {
        promo: AffiliateOffer | null
        friend: AffiliateOffer | null
    }
}

export type PricingPlanLabel = 'Standard' | 'Premium' | 'Teams' | 'Plus' | 'Pro' | 'Max'

export interface ResolvedPlanOffer {
    source: 'sale' | 'promo' | 'friend'
    offCents: number
    finalCents: number
    percentOff: number | null
    amountOff: number | null
    code: string | null
    recurring: boolean
}

/**
 * Codex R2 #17: compute the exact winning offer for one plan card using the same eligible base
 * and comparison rules as Checkout (`pickBestReferralQuote` + `resolveCheckoutDiscount`):
 * - Friend discount applies to `eligibleBaseCents` (base Teams price only, excluding extra seats).
 * - Promo applies only to covered plans and orders meeting `minimum`, preferring recurring coupons
 *   over one-time offers ONLY on Cloud plans.
 * - A running sale competes on `listCents`, and the larger discount (or recurring Cloud promo) wins.
 */
export function resolvePlanPricingOffer(
    offer: AffiliateOffer | null,
    plan: {
        label: PricingPlanLabel
        isCloud: boolean
        listCents: number
        eligibleBaseCents: number
        salePercentOff: number
    }
): ResolvedPlanOffer | null {
    const promo = offer?.candidates
        ? offer.candidates.promo
        : offer && offer.kind !== 'friend'
        ? offer
        : null
    const friend = offer?.candidates
        ? offer.candidates.friend
        : offer && offer.kind === 'friend'
        ? offer
        : null

    let promoChoice: { off: number; recurring: boolean; offer: AffiliateOffer } | null = null
    if (promo && (promo.allPlans || promo.plans.includes(plan.label))) {
        if (!promo.minimum || plan.listCents >= promo.minimum) {
            const promoBase = promo.allPlans ? plan.listCents : plan.eligibleBaseCents
            const off =
                promo.percentOff !== null
                    ? Math.round((promoBase * promo.percentOff) / 100)
                    : promo.amountOff !== null
                    ? Math.min(promo.amountOff, promoBase)
                    : 0
            if (off > 0) {
                const recurring =
                    plan.isCloud && (promo.duration === 'forever' || promo.duration === 'repeating')
                promoChoice = { off, recurring, offer: promo }
            }
        }
    }

    let friendChoice: { off: number; offer: AffiliateOffer } | null = null
    if (friend && friend.percentOff && friend.percentOff > 0) {
        const off = Math.round((plan.eligibleBaseCents * friend.percentOff) / 100)
        if (off > 0) friendChoice = { off, offer: friend }
    }

    let bestReferral: {
        source: 'promo' | 'friend'
        off: number
        recurring: boolean
        offer: AffiliateOffer
    } | null = null
    if (promoChoice && friendChoice) {
        if (plan.isCloud && promoChoice.recurring) {
            bestReferral = { source: 'promo', ...promoChoice }
        } else if (promoChoice.off >= friendChoice.off) {
            bestReferral = { source: 'promo', ...promoChoice }
        } else {
            bestReferral = { source: 'friend', off: friendChoice.off, recurring: false, offer: friendChoice.offer }
        }
    } else if (promoChoice) {
        bestReferral = { source: 'promo', ...promoChoice }
    } else if (friendChoice) {
        bestReferral = { source: 'friend', off: friendChoice.off, recurring: false, offer: friendChoice.offer }
    }

    const saleOff = plan.salePercentOff > 0 ? Math.round((plan.listCents * plan.salePercentOff) / 100) : 0
    if (saleOff > 0) {
        if (bestReferral && ((plan.isCloud && bestReferral.recurring) || bestReferral.off >= saleOff)) {
            return {
                source: bestReferral.source,
                offCents: bestReferral.off,
                finalCents: Math.max(0, plan.listCents - bestReferral.off),
                percentOff: bestReferral.offer.percentOff,
                amountOff: bestReferral.offer.amountOff,
                code: bestReferral.source === 'promo' ? bestReferral.offer.code : null,
                recurring: bestReferral.recurring,
            }
        }
        return {
            source: 'sale',
            offCents: saleOff,
            finalCents: Math.max(0, plan.listCents - saleOff),
            percentOff: plan.salePercentOff,
            amountOff: null,
            code: null,
            recurring: false,
        }
    }

    if (!bestReferral) return null
    return {
        source: bestReferral.source,
        offCents: bestReferral.off,
        finalCents: Math.max(0, plan.listCents - bestReferral.off),
        percentOff: bestReferral.offer.percentOff,
        amountOff: bestReferral.offer.amountOff,
        code: bestReferral.source === 'promo' ? bestReferral.offer.code : null,
        recurring: bestReferral.recurring,
    }
}

function money(cents: number) {
    return `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`
}

function list(items: string[]) {
    return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0]
}

/** The pricing section's sentence for `offer`, such as "40% off Standard, Premium and Teams." after the code. */
export function offerTerms(offer: AffiliateOffer): string {
    if (offer.kind === 'friend' && offer.percentOff) {
        return `${offer.percentOff}% off your first Lifetime license or Cloud plan. On a Cloud plan, it covers the first payment.`
    }
    const discount = offer.percentOff ? `${offer.percentOff}% off` : money(offer.amountOff ?? 0) + ' off'
    let terms = `${discount} ${offer.allPlans ? 'any plan' : list(offer.plans)}.`
    if (offer.cloud && offer.duration === 'once') terms += ' On a Cloud plan, it covers the first payment.'
    if (offer.cloud && offer.duration === 'repeating' && offer.months)
        terms += ` On a Cloud plan, it covers the first ${offer.months === 1 ? 'month' : `${offer.months} months`}.`
    if (offer.minimum) terms += ` For orders of ${money(offer.minimum)} or more.`
    return terms
}

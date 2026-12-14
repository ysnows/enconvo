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
    /** Exact Checkout lookup keys covered (per price/product and billing period, Codex R4 #9). */
    lookupKeys?: string[]
    allPlans: boolean
    /** Whether a product-scoped coupon also covers the `teams_seat` add-on product (Codex R3 #11). */
    coversTeamsSeats?: boolean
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

export type PricingPlanLabel = 'Standard' | 'Premium' | 'Teams' | 'Starter' | 'Plus' | 'Pro' | 'Max'

export interface ResolvedPlanOffer {
    source: 'sale' | 'promo' | 'friend'
    offCents: number
    finalCents: number
    percentOff: number | null
    amountOff: number | null
    code: string | null
    recurring: boolean
}

export interface PricingQuoteLine {
    unitCents: number
    quantity?: number
    /** True for additional `teams_seat` line items; excluded from Friend discount and included in promo only when `coversTeamsSeats` or `allPlans`. */
    isTeamsSeat?: boolean
}

/**
 * Codex R2 #17 / Codex R3 #11: single shared pricing quote helper used by BOTH plan cards and
 * the comparison table, matching Checkout (`quoteAffiliateDiscount` + `quoteFriendDiscount` +
 * `resolveCheckoutDiscount`) with exact product coverage and line-item quantities:
 * - Friend discount applies strictly to the eligible base line(s), excluding `teams_seat` add-ons.
 * - Promo applies only to covered plans and orders meeting `minimum`, summing every line item its
 *   coupon covers (`allPlans`, base plan lines, and `teams_seat` lines when `coversTeamsSeats` is true).
 *   Recurring promos beat one-time offers ONLY on Cloud plans.
 * - A running sale competes on the full subtotal (`listCents`), and the larger discount (or
 *   recurring Cloud promo) wins.
 */
export function resolvePlanPricingOffer(
    offer: AffiliateOffer | null,
    plan: {
        label: PricingPlanLabel
        isCloud: boolean
        /** Exact Checkout lookup key (e.g. `monthly`, `yearly`, `standard`) for per-billing-period coverage (Codex R4 #9). */
        lookupKey?: string
        lines?: PricingQuoteLine[]
        listCents?: number
        eligibleBaseCents?: number
        salePercentOff: number
    }
): ResolvedPlanOffer | null {
    const lineItems: PricingQuoteLine[] = plan.lines?.length
        ? plan.lines
        : [
              { unitCents: plan.eligibleBaseCents ?? plan.listCents ?? 0, quantity: 1 },
              ...(plan.listCents !== undefined &&
              plan.eligibleBaseCents !== undefined &&
              plan.listCents > plan.eligibleBaseCents
                  ? [{ unitCents: plan.listCents - plan.eligibleBaseCents, quantity: 1, isTeamsSeat: true }]
                  : []),
          ]
    const lineTotal = (line: PricingQuoteLine) => line.unitCents * (line.quantity ?? 1)
    const listCents = lineItems.reduce((sum, line) => sum + lineTotal(line), 0)
    const eligibleBaseCents = lineItems.reduce((sum, line) => (line.isTeamsSeat ? sum : sum + lineTotal(line)), 0)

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
    const promoCoversPlan = Boolean(
        promo &&
            (promo.allPlans ||
                (plan.lookupKey && Array.isArray(promo.lookupKeys)
                    ? promo.lookupKeys.includes(plan.lookupKey)
                    : promo.plans.includes(plan.label)))
    )
    if (promo && promoCoversPlan) {
        if (!promo.minimum || listCents >= promo.minimum) {
            const promoBase = lineItems.reduce((sum, line) => {
                const covered = promo.allPlans || !line.isTeamsSeat || promo.coversTeamsSeats === true
                return covered ? sum + lineTotal(line) : sum
            }, 0)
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

    // The Friend discount covers the plans its `lookupKeys` name (never Cloud Starter).
    const friendCoversPlan = Boolean(
        friend &&
            (!plan.lookupKey || !Array.isArray(friend.lookupKeys) || friend.lookupKeys.includes(plan.lookupKey))
    )
    let friendChoice: { off: number; offer: AffiliateOffer } | null = null
    if (friend && friendCoversPlan && friend.percentOff && friend.percentOff > 0) {
        const off = Math.round((eligibleBaseCents * friend.percentOff) / 100)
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

    const saleOff = plan.salePercentOff > 0 ? Math.round((listCents * plan.salePercentOff) / 100) : 0
    if (saleOff > 0) {
        if (bestReferral && ((plan.isCloud && bestReferral.recurring) || bestReferral.off >= saleOff)) {
            return {
                source: bestReferral.source,
                offCents: bestReferral.off,
                finalCents: Math.max(0, listCents - bestReferral.off),
                percentOff: bestReferral.offer.percentOff,
                amountOff: bestReferral.offer.amountOff,
                code: bestReferral.source === 'promo' ? bestReferral.offer.code : null,
                recurring: bestReferral.recurring,
            }
        }
        return {
            source: 'sale',
            offCents: saleOff,
            finalCents: Math.max(0, listCents - saleOff),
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
        finalCents: Math.max(0, listCents - bestReferral.off),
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
        return `${offer.percentOff}% off your first Lifetime license or Plus, Pro or Max plan. On a Cloud plan, it covers the first payment.`
    }
    const discount = offer.percentOff ? `${offer.percentOff}% off` : money(offer.amountOff ?? 0) + ' off'
    let terms = `${discount} ${offer.allPlans ? 'any plan' : list(offer.plans)}.`
    if (offer.cloud && offer.duration === 'once') terms += ' On a Cloud plan, it covers the first payment.'
    if (offer.cloud && offer.duration === 'repeating' && offer.months)
        terms += ` On a Cloud plan, it covers the first ${offer.months === 1 ? 'month' : `${offer.months} months`}.`
    if (offer.minimum) terms += ` For orders of ${money(offer.minimum)} or more.`
    return terms
}

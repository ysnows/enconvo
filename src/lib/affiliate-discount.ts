import type Stripe from 'stripe'
import type { AffiliateOffer } from './affiliate-offer'
import { isLifetimeKey, lifetimePrices, lifetimeSale, lifetimeSubtotal } from './lifetime-pricing'
import { checkoutPriceId, SUBSCRIPTION_CENTS } from './stripe-prices'

// An Affiliate's promotion code or the Referral 2.0 automatic Friend first-purchase discount,
// applied for a referred visitor/account (ADR 0090, Referral 2.0): the Worker names the
// Affiliate's promotion code and/or Friend discount eligibility, and the Checkout opens with
// the best single discount applied. Stripe can't show the code box next to an applied discount,
// so if nothing applies the visitor gets the promotion code box instead.

type PaymentClient = Pick<Stripe, 'prices' | 'promotionCodes'>
type CouponClient = Pick<Stripe, 'coupons' | 'prices'>

/**
 * Plans eligible for the Referral 2.0 Friend first-purchase discount (never points packs,
 * standalone teams_seat or Cloud Starter). Mirrors the Worker's FRIEND_DISCOUNT_PLANS.
 */
export const FRIEND_DISCOUNT_PLANS = new Set([
    'standard',
    'premium',
    'teams',
    'monthly',
    'yearly',
    'pro_monthly',
    'pro_yearly',
    'max_monthly',
    'max_yearly',
])

export function isFriendDiscountEligiblePlan(lookupKey: string | null | undefined): boolean {
    return Boolean(lookupKey && FRIEND_DISCOUNT_PLANS.has(lookupKey))
}

export function friendCouponId(percent: number): string {
    return `FRIEND_REFERRAL_${percent}PCT`
}

const verifiedFriendCoupons = new Set<string>()

// The Cloud prices the Friend coupon's products come from, the same list as the Worker's
// FRIEND_CLOUD_PRICE_IDS: the site and the Worker share one stable coupon, so its products
// must match exactly or each would replace the other's. Max yearly is no longer sold, but
// its price still names the Max product; Cloud Starter stays out.
const FRIEND_CLOUD_PRICE_IDS = [
    'price_1PUnZ5P5mwiRKlICwO3oKaJZ',
    'price_1PUnbcP5mwiRKlICBAdbINOS',
    'price_1TtzpnP5mwiRKlICF1zwDrRO',
    'price_1TtzpxP5mwiRKlIC2O3cX0rd',
    'price_1TtzqDP5mwiRKlICEj5Nkmun',
    'price_1TtzqPP5mwiRKlIC3lNm6g81',
]

function eligibleFriendPriceIds(now: number): string[] {
    const lt = lifetimePrices(now)
    return [lt.standard.id, lt.premium.id, lt.teams.id, ...FRIEND_CLOUD_PRICE_IDS]
}

function friendCouponCacheKey(percent: number, now: number): string {
    const mode = process.env.STRIPE_SECRET_KEY?.startsWith('sk_live_') ? 'live' : 'test'
    const ids = eligibleFriendPriceIds(now)
    const catalogVersion = `v2_${ids.length}_${ids.map((id) => id.slice(-4)).join('')}`
    return `${mode}:${catalogVersion}:${friendCouponId(percent)}`
}

function sameProductSet(actual: string[] | undefined, expected: string[]): boolean {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false
    const set = new Set(actual)
    return expected.every((pid) => set.has(pid))
}

function isValidFriendCoupon(
    coupon: Stripe.Coupon | null | undefined,
    percent: number,
    expectedProducts: string[]
): boolean {
    return Boolean(
        coupon?.valid &&
            coupon.percent_off === percent &&
            coupon.duration === 'once' &&
            sameProductSet(coupon.applies_to?.products, expectedProducts)
    )
}

async function resolveEligibleFriendProducts(stripe: CouponClient, now: number): Promise<string[] | null> {
    const priceIds = eligibleFriendPriceIds(now)
    if (priceIds.length < 9) return null
    const retrieved = await Promise.all(priceIds.map((pid) => stripe.prices.retrieve(pid).catch(() => null)))
    const resolvedProducts = retrieved.map((p) => (p ? (typeof p.product === 'string' ? p.product : p.product?.id ?? null) : null))
    if (resolvedProducts.some((pid) => !pid)) return null
    const products = [...new Set(resolvedProducts.filter((pid): pid is string => Boolean(pid)))].sort()
    return products.length > 0 ? products : null
}

/** Drop cached verification for a Friend coupon (e.g. if Stripe rejects it as deleted or invalid). */
export function invalidateFriendDiscountCouponCache(percent: number, now = Date.now()): void {
    verifiedFriendCoupons.delete(friendCouponCacheKey(percent, now))
}

/**
 * Find or create the stable Stripe coupon for the Referral 2.0 Friend first-purchase discount
 * (`percent_off`, `duration: once`, `applies_to` limited to the exact set of 9 lifetime & Cloud
 * plan products). Verifies all properties on every cache fill, replaces any malformed stable
 * coupon before reuse, and refuses to create/reuse if any product lookup fails (M4, Codex #4).
 */
export async function ensureFriendDiscountCoupon(
    stripe: CouponClient,
    percent: number,
    now = Date.now()
): Promise<string | null> {
    if (!Number.isInteger(percent) || percent <= 0 || percent > 50) return null
    const id = friendCouponId(percent)
    const cacheKey = friendCouponCacheKey(percent, now)
    if (verifiedFriendCoupons.has(cacheKey)) return id
    const expectedProducts = await resolveEligibleFriendProducts(stripe, now)
    if (!expectedProducts) {
        console.warn(`Friend discount coupon ${id} verification aborted: missing Stripe product lookup(s)`)
        return null
    }
    let existingMalformed = false
    try {
        const existing = await stripe.coupons.retrieve(id, { expand: ['applies_to'] })
        if (isValidFriendCoupon(existing, percent, expectedProducts)) {
            verifiedFriendCoupons.add(cacheKey)
            return id
        }
        existingMalformed = true
        console.warn(`Friend discount coupon ${id} does not match expected percent/duration/products; attempting replacement`)
    } catch (error) {
        const code = (error as { statusCode?: number; code?: string })?.statusCode ?? (error as { code?: string })?.code
        if (code !== 404 && code !== 'resource_missing') {
            console.warn('Friend discount coupon retrieve failed:', (error as Error).message)
            return null
        }
    }
    if (existingMalformed) {
        if (typeof (stripe.coupons as { del?: unknown }).del !== 'function') return null
        try {
            await stripe.coupons.del(id)
        } catch (error) {
            const code = (error as { statusCode?: number; code?: string })?.statusCode ?? (error as { code?: string })?.code
            if (code !== 404 && code !== 'resource_missing') {
                console.warn(`Friend discount coupon ${id} replacement delete failed:`, (error as Error).message)
                return null
            }
        }
    }
    try {
        await stripe.coupons.create({
            id,
            name: `Friend discount (${percent}% off)`,
            percent_off: percent,
            duration: 'once',
            applies_to: { products: expectedProducts },
        })
        verifiedFriendCoupons.add(cacheKey)
        return id
    } catch (error) {
        try {
            const raced = await stripe.coupons.retrieve(id, { expand: ['applies_to'] })
            if (isValidFriendCoupon(raced, percent, expectedProducts)) {
                verifiedFriendCoupons.add(cacheKey)
                return id
            }
        } catch {}
        console.warn('Friend discount coupon create failed:', (error as Error).message)
        return null
    }
}

/** The active promotion code `code`, with its coupon's products, if a Checkout could take it now; else null. */
export async function usablePromotion(stripe: PaymentClient, code: string, now = Date.now()): Promise<Stripe.PromotionCode | null> {
    const {
        data: [promotion],
    } = await stripe.promotionCodes.list({ code, active: true, limit: 1, expand: ['data.coupon.applies_to'] })
    const coupon = promotion?.coupon
    if (!promotion || !coupon?.valid || promotion.customer) return null
    if (promotion.expires_at && promotion.expires_at * 1000 <= now) return null
    if (promotion.max_redemptions && promotion.times_redeemed >= promotion.max_redemptions) return null
    return promotion
}

type Discounts = Stripe.Checkout.SessionCreateParams.Discount[]

/** An Affiliate's or Friend Checkout discount, with how much it takes off the order, in cents. */
export interface AffiliateDiscountQuote {
    discounts: Discounts
    off: number
    /** The code keeps taking off a subscription's renewals (its coupon isn't `duration: once`). */
    recurring?: boolean
    /** Whether this quote came from a referrer's promotion code or the automatic Friend discount. */
    source?: 'promo' | 'friend'
    /** Percent off when `source === 'friend'`. */
    percent?: number
}

/** The Referral 2.0 automatic Friend first-purchase discount quote, or null when ineligible. */
export async function friendDiscountQuote(
    stripe: CouponClient,
    percent: number,
    lookupKey: string,
    lineItems: Stripe.Checkout.SessionCreateParams.LineItem[],
    now = Date.now()
): Promise<AffiliateDiscountQuote | null> {
    if (!Number.isInteger(percent) || percent <= 0 || percent > 50) return null
    if (!isFriendDiscountEligiblePlan(lookupKey)) return null
    try {
        const couponId = await ensureFriendDiscountCoupon(stripe, percent, now)
        if (!couponId) return null
        // Friend coupon applies only to the base plan product (never extra teams_seat lines).
        const lt = lifetimePrices(now)
        const baseCents =
            lookupKey === 'standard'
                ? lt.standard.cents
                : lookupKey === 'premium'
                ? lt.premium.cents
                : lookupKey === 'teams'
                ? lt.teams.cents
                : (SUBSCRIPTION_CENTS[lookupKey] ?? 0) * (lineItems[0]?.quantity ?? 1)
        const off = Math.round((baseCents * percent) / 100)
        return { discounts: [{ coupon: couponId }], off, source: 'friend', percent }
    } catch (error) {
        console.warn('Friend discount left out:', (error as Error).message)
        return null
    }
}

/**
 * Pick the larger single discount between a referrer's promotion code and the automatic Friend discount.
 * A recurring promo coupon beats a one-time Friend discount only on Cloud subscriptions (never on
 * one-time Lifetime licenses, where `duration: repeating/forever` has no renewals, M9).
 */
export function pickBestReferralQuote(
    promo: AffiliateDiscountQuote | null,
    friend: AffiliateDiscountQuote | null,
    lookupKey?: string
): AffiliateDiscountQuote | null {
    if (promo && !friend) return promo
    if (friend && !promo) return friend
    if (!promo || !friend) return null
    const isCloud = lookupKey ? Object.hasOwn(SUBSCRIPTION_CENTS, lookupKey) : false
    if (isCloud && promo.recurring) return promo
    return promo.off >= friend.off ? promo : friend
}

/** The Checkout discount for the Affiliate's `code`, or null to keep the promotion code box. */
export async function affiliateDiscountQuote(
    stripe: PaymentClient,
    code: string | null,
    lineItems: Stripe.Checkout.SessionCreateParams.LineItem[],
    now = Date.now()
): Promise<AffiliateDiscountQuote | null> {
    if (!code) return null
    try {
        const promotion = await usablePromotion(stripe, code, now)
        if (!promotion) return null
        const { coupon } = promotion

        // The plan is the first line item; Teams seats ride along on the second.
        const prices = await Promise.all(lineItems.map((item) => stripe.prices.retrieve(item.price as string)))
        const plan = prices[0]
        const productOf = (price?: Stripe.Price) => (typeof price?.product === 'string' ? price.product : price?.product?.id)
        const product = productOf(plan)
        if (!plan || (coupon.applies_to && !coupon.applies_to.products.includes(product))) return null
        if (coupon.amount_off && coupon.currency !== plan.currency) return null
        const lineTotal = (price: Stripe.Price, i: number) => (price.unit_amount ?? 0) * (lineItems[i].quantity ?? 1)
        const { minimum_amount, minimum_amount_currency } = promotion.restrictions
        if (minimum_amount) {
            const subtotal = prices.reduce((sum, price, i) => sum + lineTotal(price, i), 0)
            if (minimum_amount_currency !== plan.currency || subtotal < minimum_amount) return null
        }
        const eligible = prices.reduce(
            (sum, price, i) =>
                !coupon.applies_to || coupon.applies_to.products.includes(productOf(price) ?? '') ? sum + lineTotal(price, i) : sum,
            0
        )
        const off = coupon.percent_off ? Math.round((eligible * coupon.percent_off) / 100) : Math.min(coupon.amount_off ?? 0, eligible)
        const recurring = coupon.duration === 'forever' || coupon.duration === 'repeating'
        return { discounts: [{ promotion_code: promotion.id }], off, source: 'promo', ...(recurring ? { recurring } : {}) }
    } catch (error) {
        console.warn('Affiliate promotion code left out:', (error as Error).message)
        return null
    }
}

export interface ResolvedCheckoutDiscount {
    discounts: Discounts
    source: 'promo' | 'friend' | 'sale'
    friendPercent?: number
}

/**
 * Resolves the winning single discount (sale vs referrer promotion code vs automatic Friend discount)
 * along with its source so Checkout metadata can record `friend_discount`.
 */
export function resolveCheckoutDiscount(
    lookupKey: string,
    lineItems: Stripe.Checkout.SessionCreateParams.LineItem[],
    affiliate: AffiliateDiscountQuote | null,
    now = Date.now()
): ResolvedCheckoutDiscount | null {
    const lifetime = isLifetimeKey(lookupKey)
    const cloud = Object.hasOwn(SUBSCRIPTION_CENTS, lookupKey)
    const sale = lifetime || cloud ? lifetimeSale(now) : null
    if (!sale) {
        if (!affiliate) return null
        return {
            discounts: affiliate.discounts,
            source: affiliate.source === 'friend' ? 'friend' : 'promo',
            ...(affiliate.source === 'friend' && affiliate.percent ? { friendPercent: affiliate.percent } : {}),
        }
    }
    if (cloud && affiliate?.recurring) {
        return { discounts: affiliate.discounts, source: 'promo' }
    }
    const subtotal = lifetime ? lifetimeSubtotal(lineItems) : SUBSCRIPTION_CENTS[lookupKey] * (lineItems[0]?.quantity ?? 1)
    const saleOff = Math.round((subtotal * sale.percentOff) / 100)
    if (affiliate && affiliate.off >= saleOff) {
        return {
            discounts: affiliate.discounts,
            source: affiliate.source === 'friend' ? 'friend' : 'promo',
            ...(affiliate.source === 'friend' && affiliate.percent ? { friendPercent: affiliate.percent } : {}),
        }
    }
    return { discounts: [{ coupon: sale.coupon }], source: 'sale' }
}

/**
 * The discount a Checkout opens with, or null to keep the code box. During a lifetime sale
 * (lifetime-pricing.ts) a lifetime license, and a Cloud plan's first payment, get the sale's
 * coupon, unless the Affiliate's code takes at least as much off: KENMOO2026's 40% stays the
 * lowest price. An Affiliate code that keeps taking off a Cloud plan's renewals always wins,
 * since the sale takes off the first payment only. Mirrors the Worker's checkoutDiscount.
 */
export function checkoutDiscount(
    lookupKey: string,
    lineItems: Stripe.Checkout.SessionCreateParams.LineItem[],
    affiliate: AffiliateDiscountQuote | null,
    now = Date.now()
): Discounts | null {
    return resolveCheckoutDiscount(lookupKey, lineItems, affiliate, now)?.discounts ?? null
}

/** True for Stripe refusing a Checkout's parameters, which a Checkout without the discount may not hit. */
export function isInvalidRequest(error: unknown): boolean {
    return (error as { type?: string })?.type === 'StripeInvalidRequestError'
}

// The pricing section's plans, in its order, by the lookup keys their buttons send.
const OFFER_PLANS = [
    { label: 'Standard', keys: ['standard'], cloud: false },
    { label: 'Premium', keys: ['premium'], cloud: false },
    { label: 'Teams', keys: ['teams'], cloud: false },
    { label: 'Starter', keys: ['starter_monthly', 'starter_yearly'], cloud: true },
    { label: 'Plus', keys: ['monthly', 'yearly'], cloud: true },
    { label: 'Pro', keys: ['pro_monthly', 'pro_yearly'], cloud: true },
    { label: 'Max', keys: ['max_monthly'], cloud: true },
]

// A price never moves to another product, so each is looked up once per server.
const productOfPrice = new Map<string, Promise<string>>()

function productOf(stripe: PaymentClient, price: string): Promise<string> {
    let product = productOfPrice.get(price)
    if (!product) {
        product = stripe.prices.retrieve(price).then((found) => (typeof found.product === 'string' ? found.product : found.product.id))
        product.catch(() => productOfPrice.delete(price))
        productOfPrice.set(price, product)
    }
    return product
}

/**
 * The offer behind the Affiliate promotion code `code`, if a Checkout could take it now and it
 * covers a plan of the pricing section (all of a plan's prices), in USD; else null. Stripe errors
 * are thrown, for the caller to show nothing.
 */
export async function affiliateOffer(stripe: PaymentClient, code: string, now = Date.now()): Promise<AffiliateOffer | null> {
    const promotion = await usablePromotion(stripe, code, now)
    if (!promotion) return null
    const { coupon, restrictions } = promotion
    if ((coupon.amount_off && coupon.currency !== 'usd') || (restrictions.minimum_amount && restrictions.minimum_amount_currency !== 'usd'))
        return null
    const covered = coupon.applies_to ? new Set(coupon.applies_to.products) : null
    const allKeys = OFFER_PLANS.flatMap((plan) => plan.keys)
    let plans = OFFER_PLANS
    let lookupKeys = allKeys
    let coversTeamsSeats = !covered
    if (covered) {
        const [perKey, teamsSeatProduct] = await Promise.all([
            Promise.all(
                allKeys.map(async (key) => ({
                    key,
                    ok: covered.has(await productOf(stripe, checkoutPriceId(key, now)!)),
                }))
            ),
            productOf(stripe, checkoutPriceId('teams_seat', now)!),
        ])
        const coveredKeySet = new Set(perKey.filter((entry) => entry.ok).map((entry) => entry.key))
        lookupKeys = allKeys.filter((key) => coveredKeySet.has(key))
        plans = OFFER_PLANS.filter((plan) => plan.keys.some((key) => coveredKeySet.has(key)))
        coversTeamsSeats = covered.has(teamsSeatProduct)
    }
    if (!plans.length) return null
    return {
        code: promotion.code,
        percentOff: coupon.percent_off ?? null,
        amountOff: coupon.amount_off ?? null,
        duration: coupon.duration,
        months: coupon.duration_in_months ?? null,
        plans: plans.map((plan) => plan.label),
        lookupKeys,
        allPlans: !covered,
        coversTeamsSeats,
        cloud: plans.some((plan) => plan.cloud),
        minimum: restrictions.minimum_amount ?? null,
    }
}

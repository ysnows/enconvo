import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import Stripe from 'stripe'
import { affiliateOffer } from '@/lib/affiliate-discount'
import { affiliateCode } from '@/lib/affiliate-journey'
import type { AffiliateOffer } from '@/lib/affiliate-offer'
import { authCookieOptions, LEGACY_AUTH_COOKIE } from '@/lib/auth-cookie'
import { lifetimePrices } from '@/lib/lifetime-pricing'
import { advertisesPromotionCode } from '@/data/ltdOffer'
import { workerRequest } from '@/lib/worker-api'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)

function hasAuthCookie(cookies: Partial<Record<string, string>>): boolean {
    return Object.keys(cookies).some((name) => name.replace(/^__Host-/, '').startsWith(LEGACY_AUTH_COOKIE))
}

/**
 * GET `?via=<code>`, for the pricing section: `{ offer }`, what a Checkout through that Affiliate
 * link gets applied (ADR 0090), or null. The Worker names the approved Affiliate's promotion code
 * and Stripe says what it takes off; anonymous answers are cached for 5 minutes. When a signed-in
 * session cookie is present, the Worker also checks account eligibility so top-plan accounts (or
 * the Affiliate's own account) are not promised a discount Checkout will omit.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<{ offer: AffiliateOffer | null }>) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET')
        return res.status(405).end()
    }
    const via = affiliateCode(req.query.via)
    const hasCookie = hasAuthCookie(req.cookies)
    if (!via && !hasCookie) {
        res.setHeader('Cache-Control', 'no-store')
        return res.status(200).json({ offer: null })
    }
    const personalized = req.query.personalized === '1' || hasCookie || !via
    try {
        let accessToken: string | undefined
        if (hasCookie) {
            const supabase = createServerSupabaseClient({ req, res }, { cookieOptions: authCookieOptions })
            const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
            accessToken = session?.access_token
        }
        if (!via && !accessToken) {
            res.setHeader('Cache-Control', 'private, no-store')
            return res.status(200).json({ offer: null })
        }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        if (accessToken) headers.accessToken = accessToken
        const result = await workerRequest<{
            promotion_code: string | null
            friend_discount_percent?: number
            referrer_name?: string | null
            already_paid?: boolean
            window_days?: number
        }>('/api/affiliate/offer', {
            method: 'POST',
            headers,
            body: JSON.stringify(via ? { via } : {}),
            // The Worker opens a new database connection for it, which takes about 1.5 seconds.
            signal: AbortSignal.timeout(4000),
        })
        if (!result.ok) {
            // m6: an older Worker deployed before Referral 2.0 rejects `{}` with 400 when `via` is absent;
            // fail quietly instead of logging noisy warnings during rolling deploys.
            if (!via && result.status === 400) {
                res.setHeader('Cache-Control', 'private, no-store')
                return res.status(200).json({ offer: null })
            }
            throw new Error(`Worker answered ${result.status} ${result.reason}`)
        }
        const code = result.data.promotion_code
        // A code the site no longer advertises still applies at Checkout; pricing just doesn't show it.
        const promoOffer = code && advertisesPromotionCode(code) ? await affiliateOffer(stripe, code) : null
        const friendPercent = Number(result.data.friend_discount_percent ?? 0)
        const friendEligible = friendPercent > 0 && result.data.already_paid !== true
        const friendOffer: AffiliateOffer | null = friendEligible
            ? {
                  code: '',
                  kind: 'friend',
                  referrerName: result.data.referrer_name ?? null,
                  windowDays: result.data.window_days ?? 90,
                  percentOff: friendPercent,
                  amountOff: null,
                  duration: 'once',
                  months: null,
                  plans: ['Standard', 'Premium', 'Teams', 'Plus', 'Pro', 'Max'],
                  // Every plan but Cloud Starter, which the Friend discount leaves out.
                  lookupKeys: ['standard', 'premium', 'teams', 'monthly', 'yearly', 'pro_monthly', 'pro_yearly', 'max_monthly'],
                  allPlans: false,
                  cloud: true,
                  minimum: null,
              }
            : null

        const promoTagged: AffiliateOffer | null = promoOffer ? { ...promoOffer, kind: 'promo' } : null
        let offer: AffiliateOffer | null = null
        if (promoTagged && friendOffer) {
            // Codex R2 #17: keep BOTH candidates so every plan card (Standard, Premium, Teams,
            // Plus, Pro, Max) computes its own best offer using the exact same rules as Checkout.
            const promoRecurring = promoTagged.duration === 'forever' || promoTagged.duration === 'repeating'
            const coversLifetime =
                promoTagged.allPlans ||
                promoTagged.plans.some((p) => p === 'Standard' || p === 'Premium' || p === 'Teams')
            const ltStandardCents = lifetimePrices().standard.cents
            const friendStandardOff = Math.round((ltStandardCents * friendPercent) / 100)
            const promoPrimary =
                promoTagged.percentOff !== null
                    ? promoTagged.percentOff >= friendPercent || (promoRecurring && promoTagged.cloud && !coversLifetime)
                    : promoTagged.amountOff !== null
                    ? promoTagged.amountOff >= friendStandardOff
                    : false
            const primary = promoPrimary ? promoTagged : friendOffer
            offer = {
                ...primary,
                candidates: { promo: promoTagged, friend: friendOffer },
            }
        } else if (promoTagged) {
            offer = { ...promoTagged, candidates: { promo: promoTagged, friend: null } }
        } else if (friendOffer) {
            offer = { ...friendOffer, candidates: { promo: null, friend: friendOffer } }
        }

        if (personalized) {
            res.setHeader('Cache-Control', 'private, no-store')
        } else {
            res.setHeader('Vary', 'Cookie')
            res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
        }
        return res.status(200).json({ offer })
    } catch (error) {
        console.warn('Affiliate offer left out:', (error as Error).message)
        res.setHeader('Cache-Control', 'no-store')
        return res.status(200).json({ offer: null })
    }
}

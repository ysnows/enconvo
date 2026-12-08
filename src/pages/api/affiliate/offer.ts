import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import Stripe from 'stripe'
import { affiliateOffer } from '@/lib/affiliate-discount'
import { affiliateCode } from '@/lib/affiliate-journey'
import type { AffiliateOffer } from '@/lib/affiliate-offer'
import { authCookieOptions, LEGACY_AUTH_COOKIE } from '@/lib/auth-cookie'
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
    if (!via) {
        res.setHeader('Cache-Control', 'no-store')
        return res.status(400).json({ offer: null })
    }
    const personalized = req.query.personalized === '1' || hasAuthCookie(req.cookies)
    try {
        let accessToken: string | undefined
        if (hasAuthCookie(req.cookies)) {
            const supabase = createServerSupabaseClient({ req, res }, { cookieOptions: authCookieOptions })
            const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
            accessToken = session?.access_token
        }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        if (accessToken) headers.accessToken = accessToken
        const result = await workerRequest<{ promotion_code: string | null }>('/api/affiliate/offer', {
            method: 'POST',
            headers,
            body: JSON.stringify({ via }),
            // The Worker opens a new database connection for it, which takes about 1.5 seconds.
            signal: AbortSignal.timeout(4000),
        })
        if (!result.ok) throw new Error(`Worker answered ${result.status} ${result.reason}`)
        const code = result.data.promotion_code
        const offer = code ? await affiliateOffer(stripe, code) : null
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

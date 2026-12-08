import { getLocale, localizePath } from '@/i18n/locale'
import Stripe from 'stripe'
import { withAuth } from '@/utils/auth'
import {
  affiliateCheckoutDiscount,
  affiliateJourneyFrom,
  affiliateMetadata,
  reportAffiliateCheckout,
} from '@/lib/affiliate-journey'
import {
  campaignJourneyFrom,
  campaignMetadata,
  reportCampaignCheckout,
} from '@/lib/campaign-journey'
import {
  affiliateDiscountQuote,
  friendDiscountQuote,
  invalidateFriendDiscountCouponCache,
  isInvalidRequest,
  pickBestReferralQuote,
  resolveCheckoutDiscount,
} from '@/lib/affiliate-discount'
import { checkoutPriceId } from '@/lib/stripe-prices'
import { checkoutRenewalTerms } from '@/lib/renewal-terms'
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)

const TEAMS_MIN_SEATS = 5
const TEAMS_MAX_SEATS = 500

const TRUSTED_ORIGINS = new Set([
  'https://www.enconvo.com',
  'https://enconvo.com',
  'https://www.enconvo.ai',
  'https://enconvo.ai',
  'https://test.enconvo.com',
])

function checkoutOrigin(raw: string | undefined): string {
  const fallback = 'https://www.enconvo.com'
  if (!raw) return fallback
  try {
    const parsed = new URL(raw)
    if (TRUSTED_ORIGINS.has(parsed.origin)) return parsed.origin
    if (process.env.NEXT_PUBLIC_SITE_URL) {
      const configured = new URL(process.env.NEXT_PUBLIC_SITE_URL)
      if (parsed.origin === configured.origin) return parsed.origin
    }
    if (
      process.env.NODE_ENV !== 'production' &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.origin
    }
  } catch {}
  return fallback
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    res.status(405).end('Method Not Allowed')
    return
  }

  const { lookupKey, seats, quantity } = req.body
  // "Use another code instead": no applied discount, so Checkout shows the code box. Stripe
  // takes an applied code or the box, never both, so a buyer who wants another code than the
  // one we'd apply (a running sale's, an Affiliate's) asks for the box.
  const ownCode = req.body.ownCode === true
  const email = req.user.email

  let mode: 'payment' | 'subscription' = 'payment'
  if (
    [
      'monthly',
      'yearly',
      'pro_monthly',
      'pro_yearly',
      'max_monthly',
      'max_yearly',
    ].includes(lookupKey)
  ) {
    mode = 'subscription'
  }

  const isTopUpPoints =
    lookupKey === '250000_points' ||
    lookupKey === '1500000_points' ||
    lookupKey === '3000000_points'

  const from = isTopUpPoints ? 'points_top_up' : 'subscription'
  // The success page shows Team admins where to assign their Seats (ADR 0112).
  const planParam =
    lookupKey === 'teams' || lookupKey === 'teams_seat' ? '&plan=teams' : ''

  try {
    // Create Checkout Sessions from body params. Lifetime prices follow their schedule.
    const now = Date.now()
    const priceId = checkoutPriceId(lookupKey, now)
    if (!priceId) {
      res
        .status(400)
        .json({ statusCode: 400, message: `Unknown plan: ${lookupKey}` })
      return
    }

    let line_items: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      { price: priceId, quantity: 1 },
    ]
    if (lookupKey === 'teams') {
      // `seats` is the TOTAL seat count; the base price includes the first 5.
      const totalSeats = Math.floor(Number(seats) || TEAMS_MIN_SEATS)
      if (totalSeats < TEAMS_MIN_SEATS || totalSeats > TEAMS_MAX_SEATS) {
        res
          .status(400)
          .json({
            statusCode: 400,
            message: `Teams seats must be between ${TEAMS_MIN_SEATS} and ${TEAMS_MAX_SEATS}`,
          })
        return
      }
      const extraSeats = totalSeats - TEAMS_MIN_SEATS
      if (extraSeats > 0) {
        line_items.push({
          price: checkoutPriceId('teams_seat', now),
          quantity: extraSeats,
        })
      }
    } else if (lookupKey === 'teams_seat') {
      // Add-on-only purchase: `quantity` extra seats for an existing Teams license.
      const qty = Math.floor(Number(quantity) || 0)
      if (qty < 1 || qty > TEAMS_MAX_SEATS) {
        res
          .status(400)
          .json({ statusCode: 400, message: 'quantity must be at least 1' })
        return
      }
      line_items = [{ price: priceId, quantity: qty }]
    }

    const journey = affiliateJourneyFrom(req.cookies)
    const campaignVisitor = campaignJourneyFrom(req.cookies)

    // Create a checkout session with Stripe
    // For one-time payments, we enable invoice creation to ensure customers receive an invoice
    const returnOrigin = checkoutOrigin(req.headers.origin)
    const session_data: Stripe.Checkout.SessionCreateParams = {
      line_items,
      mode: mode,
      success_url: `${returnOrigin}${localizePath(
        '/pay_success',
        getLocale(req.body.locale)
      )}?success=true&session_id={CHECKOUT_SESSION_ID}&from=${from}${planParam}`,
      cancel_url: `${returnOrigin}${localizePath(
        '/pay_success',
        getLocale(req.body.locale)
      )}?canceled=true&from=${from}`,
      automatic_tax: { enabled: true },
      client_reference_id: email,
      customer_email: email,
      // Send invoice for one-time payments (when mode is 'payment')
      invoice_creation: mode === 'payment' ? { enabled: true } : undefined,
      metadata: {
        ...affiliateMetadata(journey),
        ...campaignMetadata(campaignVisitor),
      },
    }

    // A subscription's Subscribe button carries its renewal terms, read from its price while
    // the Affiliate's code is checked.
    const renewalTerms =
      mode === 'subscription'
        ? checkoutRenewalTerms(stripe, line_items)
        : Promise.resolve(null)

    // A referred visitor/account gets their referrer's promotion code or the automatic Friend
    // first-purchase discount (Referral 2.0), weighed against any running sale so the largest
    // single discount wins; everyone else sees the promotion code box.
    const discountInfo = ownCode
      ? null
      : await affiliateCheckoutDiscount(req.accessToken, journey, lookupKey, 4000, {
          reserveFriendDiscount: true,
        })
    const [promoQuote, friendQuote] = ownCode || !discountInfo
      ? [null, null]
      : await Promise.all([
          affiliateDiscountQuote(stripe, discountInfo.promotion_code, line_items, now),
          discountInfo.friend_discount_eligible && discountInfo.friend_discount_percent > 0
            ? friendDiscountQuote(
                stripe,
                discountInfo.friend_discount_percent,
                lookupKey,
                line_items,
                now
              )
            : Promise.resolve(null),
        ])
    const affiliate = pickBestReferralQuote(promoQuote, friendQuote, lookupKey)
    const terms = await renewalTerms
    if (terms) session_data.custom_text = { submit: { message: terms } }
    const resolved = ownCode
      ? null
      : resolveCheckoutDiscount(lookupKey, line_items, affiliate, now)
    const discounts = resolved?.discounts ?? null
    const friendHoldToken = discountInfo?.friend_hold_token ?? null
    const friendHoldExpiresAt = discountInfo?.friend_hold_expires_at ?? null
    const appliedFriend = resolved?.source === 'friend' && Boolean(resolved.friendPercent)
    if (friendHoldToken && !appliedFriend) {
      // A running sale or promo beat the Friend discount: release the reservation immediately.
      await reportAffiliateCheckout(req.accessToken, null, undefined, lookupKey, 2500, {
        friendHoldToken,
        releaseFriendHold: true,
      })
    }
    if (appliedFriend && resolved?.friendPercent) {
      session_data.metadata = {
        ...session_data.metadata,
        friend_discount: '1',
        friend_discount_percent: String(resolved.friendPercent),
        ...(!journey && discountInfo?.referrer_code
          ? { via: discountInfo.referrer_code }
          : {}),
      }
    }
    let session: Stripe.Checkout.Session
    let boundFriendHold = false
    try {
      session = await stripe.checkout.sessions.create(
        discounts
          ? {
              ...session_data,
              ...(appliedFriend && friendHoldExpiresAt ? { expires_at: friendHoldExpiresAt } : {}),
              discounts,
            }
          : { ...session_data, allow_promotion_codes: true }
      )
      boundFriendHold = appliedFriend && Boolean(friendHoldToken)
    } catch (err) {
      if (appliedFriend && friendHoldToken) {
        await reportAffiliateCheckout(req.accessToken, null, undefined, lookupKey, 2500, {
          friendHoldToken,
          releaseFriendHold: true,
        })
      }
      if (!discounts || !isInvalidRequest(err)) throw err
      console.warn('Checkout discount refused:', err.message)
      if (resolved?.source === 'friend' && resolved.friendPercent) {
        invalidateFriendDiscountCouponCache(resolved.friendPercent, now)
      }
      // M10: strip Friend discount metadata on the no-discount retry so webhook analytics don't misreport it.
      const retryMetadata = { ...session_data.metadata }
      delete retryMetadata.friend_discount
      delete retryMetadata.friend_discount_percent
      session = await stripe.checkout.sessions.create({
        ...session_data,
        metadata: retryMetadata,
        allow_promotion_codes: true,
      })
    }
    // Both journeys record the Checkout step side by side, and bind any reserved Friend hold synchronously.
    await Promise.all([
      reportAffiliateCheckout(
        req.accessToken,
        journey,
        session.id,
        lookupKey,
        1500,
        boundFriendHold
          ? {
              friendHoldToken,
              expiresAt: session.expires_at ?? friendHoldExpiresAt,
            }
          : undefined
      ),
      reportCampaignCheckout(
        req.accessToken,
        campaignVisitor,
        session.id,
        lookupKey
      ),
    ])

    res.json({ url: session.url })
    res.end()
  } catch (err) {
    console.error('Stripe error:', err)
    // A fixed text: Stripe's own message can name internal keys or permissions.
    res
      .status(500)
      .json({ statusCode: 500, message: 'Could not start checkout.' })
  }
}

export default withAuth(handler)

import { getLocale, localizePath } from '@/i18n/locale'
import Stripe from 'stripe'
import { NextApiRequest, NextApiResponse } from 'next'
import { withAuth } from '@/utils/auth'
import { billingCustomerId } from '@/lib/billing-customer'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

const TRUSTED_ORIGINS = new Set([
  'https://www.enconvo.com',
  'https://enconvo.com',
  'https://www.enconvo.ai',
  'https://enconvo.ai',
  'https://test.enconvo.com',
])

function portalOrigin(raw: string | undefined): string {
  const fallback = 'https://enconvo.com'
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

/**
 * Every customer under the email, newest first, each with the subscriptions that haven't
 * ended. A key that may not read subscriptions still gets the customers, so the billing page
 * opens as it did before the subscriptions were asked for.
 */
async function customersOf(email: string) {
  // Stripe drops an empty filter and would list the customers of every account. withAuth
  // already refuses a session without an email; this holds if that ever changes.
  if (!email) throw new Error('billing_portal: no email to list customers for')
  try {
    const { data } = await stripe.customers.list({
      email,
      limit: 100,
      expand: ['data.subscriptions'],
    })
    return data
  } catch (err) {
    const { type, statusCode } = (err ?? {}) as {
      type?: string
      statusCode?: number
    }
    if (type !== 'StripePermissionError' && statusCode !== 403) throw err
    console.warn(
      'billing_portal: the Stripe key may not read subscriptions; opening the newest customer'
    )
    const { data } = await stripe.customers.list({ email, limit: 100 })
    return data
  }
}

interface AuthenticatedRequest extends NextApiRequest {
  user: {
    email: string
  }
}

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  try {
    // The customer that holds the account's subscription, not always the newest.
    const customer = billingCustomerId(await customersOf(req.user.email))
    // Nothing to manage for an account that never paid through Stripe
    // (a free account, or a license from a code).
    if (!customer) {
      return res
        .status(404)
        .json({ reason: 'no_customer', message: 'No billing records.' })
    }

    // Create Checkout Sessions from body params.
    const session = await stripe.billingPortal.sessions.create({
      customer,
      return_url: `${portalOrigin(req.headers.origin)}${localizePath(
        '/account',
        getLocale(req.body?.locale)
      )}`,
    })

    res.json({ url: session.url })
    res.end()
  } catch (err) {
    console.error('Stripe error:', err)
    // A fixed text: Stripe's own message can name the key or what it may not do.
    res.status(500).json({ statusCode: 500, message: 'Could not open billing.' })
  }
}

export default withAuth(handler)

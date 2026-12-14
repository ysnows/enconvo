// A press on a plan's button on the pricing cards or the comparison table (components/Pricing.tsx),
// on a points pack's button on the Cloud points page (pages/cloud-points.tsx), or on a Cloud
// plan's button on the Cloud pricing page (pages/cloud-pricing.tsx).

import { localizePath, type Locale } from '@/i18n/locale'
import { trackEvent } from '@/lib/analytics'
import { LEFT_FOR_CHECKOUT_KEY, purchaseReturnUrl } from '@/lib/auth-flow'
import { reportAffiliateDownload } from '@/lib/affiliate-journey'
import { reportCampaignDownload } from '@/lib/campaign-journey'
import { trackXDownload } from '@/lib/x-pixel'
import { desktopDownloadUrl } from '@/lib/desktop-downloads'
import { readVisitorOs } from '@/lib/visitor-os'

export type CheckoutPlacement = 'plan_card' | 'comparison' | 'cloud_points' | 'cloud_pricing'

/**
 * Takes the buyer on from a plan's button: Free to the download, a signed-out buyer to sign in
 * with the plan to come back to, a signed-in one to Stripe Checkout. True when the page is on
 * its way to one of those. False when checkout didn't open: the caller says so beside the button,
 * which stays the way to try again with the same choice.
 */
export async function startCheckout(
  lookupKey: string,
  locale: Locale,
  extra?: Record<string, unknown>,
  placement: CheckoutPlacement = 'plan_card'
): Promise<boolean> {
  // What the checkout route answered, for the failure's record. None when it never answered.
  let status: number | undefined
  try {
    if (lookupKey === 'free') {
      // Free is a download: the visitor's own app, the Windows or Linux Beta on those systems.
      const os = readVisitorOs()
      const beta = os === 'windows' || os === 'linux' ? os : null
      trackEvent('download_click', {
        ...(beta
          ? { platform: beta, channel: beta === 'windows' ? 'exe' : 'deb' }
          : { arch: 'auto' }),
        placement:
          placement === 'comparison' ? 'pricing_comparison' : 'pricing_free',
      })
      reportAffiliateDownload()
      reportCampaignDownload()
      trackXDownload()
      window.location.href = beta
        ? desktopDownloadUrl(beta)
        : 'https://api.enconvo.com/app/download'
      return true
    }

    // Loaded on demand, like SiteNav's: the client stays out of the homepage's first load.
    const { supabase } = await import('@/lib/supabase')
    const {
      data: { session },
    } = await supabase.auth.getSession()
    trackEvent('begin_checkout', {
      plan: lookupKey,
      placement,
      signed_in: Boolean(session),
      ...(extra?.ownCode ? { own_code: true } : {}),
    })

    const signIn = () => {
      // The Teams seats go along, or checkout would open for the license's first five.
      const returnUrl = purchaseReturnUrl(lookupKey, {
        seats: extra?.seats,
        ownCode: extra?.ownCode,
      })
      // A new purchase: signed in, it goes on to checkout (components/ResumeCheckout).
      try {
        sessionStorage.removeItem(LEFT_FOR_CHECKOUT_KEY)
      } catch {}
      window.location.href = localizePath(
        `/login?returnUrl=${encodeURIComponent(returnUrl)}`,
        locale
      )
    }

    if (!session) {
      signIn()
      return true
    }

    const response = await fetch('/api/subscription/checkout_sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        lookupKey,
        locale,
        email: session.user.email,
        ...extra,
      }),
    })
    status = response.status

    if (response.status === 401) {
      // The server refused the session this browser still holds (signed out elsewhere, or past
      // renewal), so no second press can pass. Drop it here and sign in again: /login would
      // otherwise take the buyer for signed in and fail the same way. A sign-in service that is
      // down answers 503 (utils/auth.ts), which is a failure to try again, below.
      trackEvent('checkout_failed', { plan: lookupKey, placement, status })
      try {
        await supabase.auth.signOut({ scope: 'local' })
      } catch {}
      signIn()
      return true
    }

    const data = await response.json().catch(() => null)
    if (response.ok && typeof data?.url === 'string') {
      window.location.href = data.url
      return true
    }
    console.error('Checkout did not open:', response.status, data)
  } catch (error) {
    console.error('Checkout did not open:', error)
  }
  trackEvent('checkout_failed', {
    plan: lookupKey,
    placement,
    status: status ?? 'no_answer',
  })
  return false
}

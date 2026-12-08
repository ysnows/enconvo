import { useEffect, useState } from 'react'
import { affiliateCode, readAffiliateJourney } from '@/lib/affiliate-journey'
import type { AffiliateOffer as Offer } from '@/lib/affiliate-offer'
import { mayHaveAuthState } from '@/lib/auth-cookie'

// One request per code + auth presence for the page's lifetime, shared by the pricing section and the site notice.
const offers = new Map<string, Promise<Offer | null>>()

/**
 * The offer for the Affiliate code this browser came through (ADR 0090): the promotion code its
 * Checkout gets applied and what it takes off. Null for anyone else, for a signed-in top-plan
 * account that can no longer be referred (ADR 0278), or when the code wouldn't take.
 */
export function useAffiliateOffer(): Offer | null {
  const [offer, setOffer] = useState<Offer | null>(null)

  useEffect(() => {
    // The address bar first: the journey cookie is written by the app's effect, which runs after this one.
    const via =
      affiliateCode(new URLSearchParams(window.location.search).get('via')) ??
      readAffiliateJourney()?.via ??
      null
    const signedIn = mayHaveAuthState()
    // Signed-in accounts may have account-level referral attribution (from /i/<code>, a typed code,
    // or an owned Redeem code) with no `enconvo_via` cookie, so ask the offer endpoint for them too.
    if (!via && !signedIn) return
    let cancelled = false
    const key = `${via ?? ''}:${signedIn ? 'auth' : 'anon'}`
    if (!offers.has(key)) {
      const params = new URLSearchParams()
      if (via) params.set('via', via)
      if (signedIn) params.set('personalized', '1')
      const url = `/api/affiliate/offer?${params.toString()}`
      offers.set(
        key,
        fetch(url)
          .then((response) => (response.ok ? response.json() : null))
          .then((body) => body?.offer ?? null)
          .catch(() => null)
      )
    }
    offers.get(key)?.then((value) => {
      if (!cancelled) setOffer(value)
    })
    return () => {
      cancelled = true
    }
  }, [])

  return offer
}

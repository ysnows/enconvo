type AuthQuery = Record<string, string | string[] | undefined>
const value = (entry: string | string[] | undefined) =>
  Array.isArray(entry) ? entry[0] : entry

/** Only the Affiliate portal's own local destinations opt into its sign-in flow. */
export function affiliateReturnPath(query: AuthQuery): string | null {
  const path = value(query.returnUrl)
  if (!path || /[\\\u0000-\u001f]/.test(path)) return null
  return /^\/affiliate(?:\/dashboard)?(?:[?#]|$)/.test(path) ? path : null
}

/** A plan a signed-out buyer chose on Pricing, and whether they'll enter their own code there. */
export interface PurchaseReturn {
  plan: string
  ownCode: boolean
  /** The seats chosen for a Teams license, in all. Absent when the buyer chose none. */
  seats?: number
}

/**
 * Where Pricing sends a buyer to come back to once signed in:
 * `/pricing?plan=<key>[&seats=<n>][&code=own]` (lib/plan-checkout.ts). `purchaseReturn` reads it.
 */
export function purchaseReturnUrl(
  plan: string,
  { seats, ownCode }: { seats?: unknown; ownCode?: unknown } = {}
) {
  const params = new URLSearchParams({ plan })
  if (typeof seats === 'number' && Number.isInteger(seats) && seats > 0)
    params.set('seats', String(seats))
  if (ownCode) params.set('code', 'own')
  return `/pricing?${params}`
}

/**
 * The purchase a sign-in was started for: Pricing sends a signed-out buyer to sign in with
 * `returnUrl=` a `purchaseReturnUrl`. There is no /pricing page; once signed in, the buyer goes
 * on to that plan's checkout (components/ResumeCheckout.tsx). The seats are only read as a whole
 * number: the checkout route holds them to what a Teams license allows.
 */
export function purchaseReturn(query: AuthQuery): PurchaseReturn | null {
  const path = value(query.returnUrl)
  if (!path?.startsWith('/pricing?plan=')) return null
  const params = new URLSearchParams(path.slice('/pricing?'.length))
  const plan = params.get('plan')
  if (!plan || !/^[\w-]+$/.test(plan)) return null
  // A confirmation link pasted from an email's text arrives with the return's own query split
  // into the page's (emailLinkDestination): the page's `seats` and `code` are then the return's.
  const seats = params.get('seats') ?? value(query.seats)
  const code = params.get('code') ?? value(query.code)
  return {
    plan,
    ownCode: code === 'own',
    ...(seats && /^[1-9]\d{0,3}$/.test(seats) ? { seats: Number(seats) } : {}),
  }
}

/**
 * Session storage: the plan this tab last left for checkout from a sign-in page. Back from Stripe
 * through the browser's history, that page then waits for a click instead of sending the buyer
 * straight back to Stripe. Pricing clears it when it sends a new buyer to sign in.
 */
export const LEFT_FOR_CHECKOUT_KEY = 'enconvo:left-for-checkout'

/**
 * An app's sign-in that keeps a PKCE verifier (Android's) sends its challenge: the page then hands
 * the app a one-time code (NativeRouter.openApp), never tokens, which any app could read off an
 * `enconvo://` link. Carried with the other native parameters through every sign-in path.
 */
const CHALLENGE_KEYS = ['code_challenge', 'code_challenge_method']

export interface NativeCodeChallenge {
  challenge: string
  method: string
}

/** The app's PKCE challenge in `query`, as sent; undefined when there is none (iOS, the Mac, older Android builds). */
export function nativeCodeChallenge(query: AuthQuery): NativeCodeChallenge | undefined {
  const challenge = value(query.code_challenge)
  if (!challenge) return undefined
  return { challenge, method: value(query.code_challenge_method) ?? '' }
}

/** Keep the native return destination across registration and password reset. */
export function authFlowHref(path: string, query: AuthQuery) {
  const params = new URLSearchParams()
  for (const key of ['from', 'source', 'handoff', ...CHALLENGE_KEYS, 'returnUrl', 'language']) {
    const entry = value(query[key])
    if (entry) params.set(key, entry)
  }
  const encoded = params.toString()
  return `${path}${encoded ? `?${encoded}` : ''}`
}

/** Where Google sends the user back, keeping the native return destination so the app still opens. */
export function oauthCallbackUrl(
  origin: string,
  query: AuthQuery,
  language: string
) {
  const url = new URL('/auth/callback', origin)
  url.searchParams.set('language', language)
  // A bare path isn't a valid OAuth redirect, so the callback carries a local returnUrl on.
  const returnUrl = value(query.returnUrl)
  if (returnUrl?.startsWith('/')) url.searchParams.set('returnUrl', returnUrl)
  for (const key of ['from', 'source', 'handoff', ...CHALLENGE_KEYS]) {
    const entry = value(query[key])
    if (entry) url.searchParams.set(key, entry)
  }
  return url.toString()
}

const EMAIL_LINK_KEYS = new Set(['token_hash', 'type', 'redirect_to'])

/**
 * Where an email's /auth/confirm link goes once it has signed in: the redirect the sign-up or
 * password reset asked for (`redirect_to`, the templates' `{{ .RedirectTo }}`), on this site
 * only, else the page for the link's type. Pasted from the email's text, the link arrives with
 * the redirect's own query unescaped and split into ours, so those keys go back onto it.
 */
export function emailLinkDestination(search: string, origin: string) {
  const params = new URLSearchParams(search)
  const fallback =
    params.get('type') === 'recovery' ? '/reset_password' : '/login'
  let target: URL
  try {
    target = new URL(params.get('redirect_to') || fallback, origin)
  } catch {
    target = new URL(fallback, origin)
  }
  // The Site URL stands in for a redirect Supabase didn't allow; it has nothing to continue.
  // A path that starts with `//` would leave the site once it is the only part kept.
  if (
    target.origin !== origin ||
    target.pathname === '/' ||
    target.pathname.startsWith('//')
  )
    target = new URL(fallback, origin)
  params.forEach((value, key) => {
    if (!EMAIL_LINK_KEYS.has(key) && !target.searchParams.has(key))
      target.searchParams.append(key, value)
  })
  return `${target.pathname}${target.search}`
}

import { WORKER_API_ORIGIN, workerPost, workerRequest } from './worker-api'

// Affiliate journeys (CONTEXT.md "Affiliate journey"): our own record of a visitor who
// arrived through an Affiliate link (`?via=<code>`). The `enconvo_via` cookie names the
// browser with a random visitor id and holds the latest Affiliate code; the Worker stores each step (visit, app download,
// signup or sign-in, Checkout, purchase) and decides which journey a step joins. A link's sub ID
// (`?sub=youtube`) goes only to the visit; later steps take it from there.
//
// Every later step joins the journey through its stored visit, so a visit that never
// reached the Worker (offline, a server error) would lose the Affiliate its sale. It waits
// in localStorage and is sent again on the next page, or when the browser is back online.
//
// Safari keeps a cookie a script wrote for at most 7 days, or 24 hours when the visitor came
// from a link on a site it classes as a tracker, so the website's own server sends the cookie
// back (`/api/affiliate/journey`): a cookie set by the site's response keeps all 90 days.

export const AFFILIATE_COOKIE = 'enconvo_via'
const MAX_AGE_SECONDS = 90 * 24 * 60 * 60
const CODE = /^[A-Za-z0-9_-]{1,64}$/
const VISITOR = /^[A-Za-z0-9-]{16,64}$/
const SUB = /^[a-z0-9][a-z0-9_.-]{0,63}$/
const PENDING_VISIT = `${AFFILIATE_COOKIE}:pending`
// The Worker dates a visit when it arrives, so a late one only stretches the window a little.
const PENDING_MAX_AGE_MS = 48 * 60 * 60 * 1000
const PENDING_MAX_TRIES = 10

export interface AffiliateJourney {
  visitor: string
  via: string
}

export function affiliateCode(value: unknown): string | null {
  return typeof value === 'string' && CODE.test(value) ? value : null
}

/** A link's sub ID, lowercased the way the Worker stores it; anything else is left out. */
export function affiliateSub(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const sub = value.trim().toLowerCase()
  return SUB.test(sub) ? sub : null
}

/** `<visitor>.<via>`: neither part can hold a character a cookie would need escaped. */
export function parseAffiliateCookie(value: unknown): AffiliateJourney | null {
  if (typeof value !== 'string') return null
  const dot = value.indexOf('.')
  const visitor = value.slice(0, dot)
  const via = value.slice(dot + 1)
  return dot > 0 && VISITOR.test(visitor) && CODE.test(via) ? { visitor, via } : null
}

/** The `enconvo_via` cookie for `journey`, the same whether the page or the server sets it. */
export function affiliateCookie(journey: AffiliateJourney, secure: boolean): string {
  return `${AFFILIATE_COOKIE}=${journey.visitor}.${journey.via}; Max-Age=${MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure ? '; Secure' : ''}`
}

export function readAffiliateJourney(): AffiliateJourney | null {
  try {
    const cookie = document.cookie.split(';').map(item => item.trim()).find(item => item.startsWith(`${AFFILIATE_COOKIE}=`))
    return parseAffiliateCookie(cookie?.slice(AFFILIATE_COOKIE.length + 1))
  } catch {
    return null
  }
}

/** Start or continue this browser's journey under `via` (the latest code wins, the visitor stays) and record the visit. */
export async function recordAffiliateVisit(via: string, sub: string | null = null): Promise<AffiliateJourney | null> {
  const code = affiliateCode(via)
  if (!code) return null
  const visitor = readAffiliateJourney()?.visitor
    ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
  document.cookie = affiliateCookie({ visitor, via: code }, location.protocol === 'https:')
  void fetch('/api/affiliate/journey', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => null)
  await sendVisit({ visitor, via: code, sub: affiliateSub(sub), path: location.pathname, referrer: document.referrer, at: Date.now(), tries: 0 })
  return { visitor, via: code }
}

interface PendingVisit {
  visitor: string
  via: string
  sub: string | null
  path: string
  referrer: string
  at: number
  tries: number
}

/** Send again a visit that didn't reach the Worker, while this browser's journey still names it. True once it got through. */
export async function retryPendingAffiliateVisit(): Promise<boolean> {
  const visit = readPendingVisit()
  if (!visit) return false
  const journey = readAffiliateJourney()
  const current = journey?.visitor === visit.visitor && journey.via === visit.via
  if (current && Date.now() - visit.at <= PENDING_MAX_AGE_MS && visit.tries < PENDING_MAX_TRIES) return sendVisit(visit)
  clearPendingVisit(visit)
  return false
}

async function sendVisit(visit: PendingVisit): Promise<boolean> {
  writePendingVisit({ ...visit, tries: visit.tries + 1 })
  // The Worker keeps only the path and the referring host.
  const result = await workerRequest('/api/affiliate/visit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitor: visit.visitor, via: visit.via, sub: visit.sub ?? undefined, path: visit.path, referrer: visit.referrer }),
    keepalive: true,
  })
  // Recorded (or left out on purpose) or refused for good: either way, don't send it again.
  if (result.ok || result.terminal) clearPendingVisit(visit)
  return result.ok
}

function readPendingVisit(): PendingVisit | null {
  try {
    const visit = JSON.parse(localStorage.getItem(PENDING_VISIT) ?? 'null')
    return visit && typeof visit.at === 'number' && typeof visit.tries === 'number' ? visit : null
  } catch {
    return null
  }
}

function writePendingVisit(visit: PendingVisit) {
  try {
    localStorage.setItem(PENDING_VISIT, JSON.stringify(visit))
  } catch {
    // Storage blocked: the visit gets this one try.
  }
}

/** Forget `visit`, unless a newer visit took its place in the meantime. */
function clearPendingVisit(visit: PendingVisit) {
  try {
    const stored = readPendingVisit()
    if (stored && (stored.at !== visit.at || stored.via !== visit.via)) return
    localStorage.removeItem(PENDING_VISIT)
  } catch {
    // See above.
  }
}

/** This browser's journey has a session: the Worker records a signup or sign-in. Once per tab session, visitor and account. */
export async function reportAffiliateSignIn(accessToken: string | undefined, userId: string | undefined) {
  const journey = readAffiliateJourney()
  if (!journey || !accessToken || !userId) return
  const key = `${AFFILIATE_COOKIE}:reported:${journey.visitor}:${userId}`
  try {
    if (sessionStorage.getItem(key)) return
  } catch {
    // Storage blocked: report again; the Worker records each step once.
  }
  const result = await workerPost<{ recorded: boolean; via?: string; skipped?: string }>('/api/affiliate/sign_in', accessToken, { visitor: journey.visitor })
  // No `via` and no `skipped`: the Worker has no visit for this browser yet (one still waiting to be sent), so report again later.
  // A `skipped` marker (e.g. `top_plan`) means the account cannot be referred, so stop repeating the request this session.
  if (!result.ok || (!result.data.via && !result.data.skipped)) return
  try {
    sessionStorage.setItem(key, '1')
  } catch {
    // See above.
  }
}

/**
 * Whether `href` downloads a desktop app: the Mac app (the Worker's `/app/download`, any build),
 * or the Windows or Linux Beta (this site's `/api/desktop-download`, which redirects to the file).
 */
export function isAppDownloadLink(href: string | null | undefined): boolean {
  if (!href) return false
  try {
    const url = new URL(href, location.href)
    return (
      (url.origin === WORKER_API_ORIGIN && url.pathname === '/app/download') ||
      (url.origin === location.origin &&
        url.pathname === '/api/desktop-download' &&
        !url.searchParams.has('info'))
    )
  } catch {
    return false
  }
}

/**
 * This browser's journey clicked to download the app: the Worker records the step once per visitor
 * and code. Once per tab session and visitor; it rides out the navigation the download starts.
 */
export function reportAffiliateDownload() {
  const journey = readAffiliateJourney()
  if (!journey) return
  const key = `${AFFILIATE_COOKIE}:downloaded:${journey.visitor}:${journey.via}`
  try {
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
  } catch {
    // Storage blocked: report every click; the Worker records the step once.
  }
  void workerRequest('/api/affiliate/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitor: journey.visitor }),
    keepalive: true,
  })
}

/** The journey a checkout request's cookies carry. */
export function affiliateJourneyFrom(cookies: Partial<Record<string, string>> | undefined): AffiliateJourney | null {
  return parseAffiliateCookie(cookies?.[AFFILIATE_COOKIE])
}

/** Checkout metadata naming the journey, so the Worker's webhook can record the purchase step. */
export function affiliateMetadata(journey: AffiliateJourney | null): Record<string, string> {
  return journey ? { via: journey.via, via_visitor: journey.visitor } : {}
}

export interface AffiliateCheckoutDiscountInfo {
  promotion_code: string | null
  friend_discount_percent: number
  friend_discount_eligible: boolean
  referrer_code: string | null
  friend_hold_token?: string | null
  friend_hold_expires_at?: number | null
}

const EMPTY_CHECKOUT_DISCOUNT: AffiliateCheckoutDiscountInfo = {
  promotion_code: null,
  friend_discount_percent: 0,
  friend_discount_eligible: false,
  referrer_code: null,
  friend_hold_token: null,
  friend_hold_expires_at: null,
}

/**
 * The referral checkout discount for this buyer (ADR 0090, Referral 2.0): either an Affiliate's
 * promotion code or the automatic Friend first-purchase discount (from the browser journey cookie
 * or the signed-in account's attribution). When `reserveFriendDiscount` is true, atomically
 * reserves the account's single open Friend-discounted Checkout on the Worker (Codex #3).
 * Safe against older Workers (new fields optional).
 */
export async function affiliateCheckoutDiscount(
  accessToken: string | undefined,
  journey: AffiliateJourney | null,
  plan: string | null = null,
  timeoutMs = 4000,
  options?: { reserveFriendDiscount?: boolean }
): Promise<AffiliateCheckoutDiscountInfo> {
  if (!accessToken) return EMPTY_CHECKOUT_DISCOUNT
  try {
    const body: Record<string, unknown> = {}
    if (journey?.visitor) body.visitor = journey.visitor
    if (plan) body.plan = plan
    if (options?.reserveFriendDiscount) body.reserve_friend_discount = true
    const result = await workerRequest<{
      promotion_code?: string | null
      friend_discount_percent?: number
      friend_discount_eligible?: boolean
      referrer_code?: string | null
      friend_hold_token?: string | null
      friend_hold_expires_at?: number | null
    }>('/api/affiliate/discount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', accessToken },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!result.ok) return EMPTY_CHECKOUT_DISCOUNT
    const percent = Number(result.data.friend_discount_percent ?? 0)
    return {
      promotion_code: result.data.promotion_code ?? null,
      friend_discount_percent: Number.isFinite(percent) && percent > 0 ? percent : 0,
      friend_discount_eligible: Boolean(result.data.friend_discount_eligible),
      referrer_code: result.data.referrer_code ?? null,
      friend_hold_token: typeof result.data.friend_hold_token === 'string' ? result.data.friend_hold_token : null,
      friend_hold_expires_at:
        typeof result.data.friend_hold_expires_at === 'number' ? result.data.friend_hold_expires_at : null,
    }
  } catch {
    // The Checkout opens with the promotion code box instead.
    return EMPTY_CHECKOUT_DISCOUNT
  }
}

/**
 * The promotion code of the Affiliate whose link brought this journey, for its Checkout; null for
 * none or no answer in time.
 */
export async function affiliatePromotionCode(accessToken: string | undefined, journey: AffiliateJourney | null, plan: string | null = null, timeoutMs = 4000): Promise<string | null> {
  if (!journey || !accessToken) return null
  const info = await affiliateCheckoutDiscount(accessToken, journey, plan, timeoutMs)
  return info.promotion_code
}

/**
 * Record the Checkout step (and bind or release any Friend-discount Checkout hold, Codex #3).
 * Never throws so a network hiccup never blocks a purchase.
 */
export async function reportAffiliateCheckout(
  accessToken: string | undefined,
  journey: AffiliateJourney | null,
  session: string | undefined,
  plan: string,
  timeoutMs = 1500,
  hold?: { friendHoldToken?: string | null; releaseFriendHold?: boolean; expiresAt?: number | null }
) {
  const hasHold = Boolean(hold?.friendHoldToken)
  if (!accessToken || (!hasHold && (!journey || !session))) return
  try {
    const body: Record<string, unknown> = { plan }
    if (journey?.visitor) body.visitor = journey.visitor
    if (session) body.session = session
    if (hold?.friendHoldToken) body.friend_hold_token = hold.friendHoldToken
    if (hold?.releaseFriendHold) body.release_friend_hold = true
    if (typeof hold?.expiresAt === 'number') body.expires_at = hold.expiresAt
    await workerRequest('/api/affiliate/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', accessToken },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(hasHold ? Math.max(timeoutMs, 3500) : timeoutMs),
    })
  } catch {
    // Never block a purchase on the journey record.
  }
}

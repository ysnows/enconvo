// Invites, the points tier of Affiliate (ADR 0277): the Invitee gets the Invite
// reward when they first sign in to the app, and the Inviter gets a share of the
// Invitee's first payment. An Invite link (/i/<CODE>) keeps its code in a
// first-party cookie; the site-wide auth hook (`useInviteAutoRedeem`) redeems it
// once a session exists. Dollar amounts always come from the Worker's `*_usd`
// fields; this file never converts points itself.

import { readAffiliateJourney } from '@/lib/affiliate-journey'
import { workerPost, workerRequest, type WorkerResult } from '@/lib/worker-api'

export const INVITE_COOKIE = 'enconvo_invite'
// Codex #26: match the advertised 90-day referral attribution window (renews on each /i/<code> open).
export const INVITE_COOKIE_MAX_AGE = 90 * 24 * 60 * 60
/** Fired on `window` after an automatic Redemption finishes; `detail` is the RedeemResult. */
export const INVITE_REDEEMED_EVENT = 'enconvo:invite-redeemed'

export type InviteSource = 'link' | 'code'

export interface InviteCodeInfo {
    code: string
    valid: boolean
    reward_points: number
    reward_usd: number
    /** Friend first-purchase discount percent (Referral 2.0); older Workers leave it out. */
    friend_discount_percent?: number
    /** Attribution window in days (90 in Referral 2.0). */
    window_days?: number
    /** Display name of the referrer, or null if not set. */
    referrer_name?: string | null
    /** Whose link it is (ADR 0278); a Worker from before it leaves both out. */
    tier?: 'invite' | 'affiliate' | null
    /** An approved Affiliate's current code, which starts their Affiliate journey; null for anyone else. */
    affiliate_code?: string | null
    /** Signed-in viewer flags (when accessToken is passed). */
    is_own?: boolean
    already_paid?: boolean
    can_upgrade?: boolean
}

export interface InviteRedemption {
    kind?: 'invite' | 'redeem_code'
    redeemed?: boolean
    qualified?: boolean
    reward_points: number
    reward_usd: number
    inviter?: string
    for_upgrade?: boolean
    friend_discount_percent?: number
    window_days?: number
    /** Present when `kind === 'redeem_code'` (owned multi-use or no-card Redeem code entered in the code box). */
    redeem_kind?: 'cloud' | 'lifetime'
    tier?: string
    plan?: string
    points?: number
    ends_at?: string
    owner_name?: string | null
}

/** A reward the account has not seen yet: the arrival notice announces it once. */
export interface InviteReward {
    id: string
    role: 'inviter' | 'invitee'
    points: number
    usd: number
    /** The other side of the Invite, masked. */
    email: string
}

/** Where the Inviter's share of one Invite stands; a Worker from before ADR 0277 leaves it out. */
export type InviterState =
    | 'pending_payment'
    | 'on_hold'
    | 'earned'
    | 'refunded'
    | 'expired'
    | 'credited_to_affiliate'
    | 'revoked'

export type ReferralPayoutMethod = 'points' | 'paypal' | 'wise'

export type ReferralFriendStatus =
    | 'pending_payment'
    | 'on_hold'
    | 'released'
    | 'in_review'
    | 'refunded'
    | 'expired'
    | 'redeemed_code'

export type ReferralFriendEventType =
    | 'signed_up'
    | 'redeemed_code'
    | 'purchased'
    | 'renewed'
    | 'upgraded'
    | 'released'
    | 'refunded'
    | 'disputed'
    | 'in_review'
    | 'historical_reward'

export interface ReferralFriendEvent {
    type: ReferralFriendEventType
    at: string
    plan?: string | null
    base_cents?: number | null
    reward_cents?: number | null
    reward_points?: number | null
    method?: string | null
    code?: string | null
    available_at?: string | null
}

export interface ReferralFriend {
    id: string
    email: string
    initial: string
    status: ReferralFriendStatus
    joined_at: string
    last_activity_at: string
    window_ends_at: string | null
    hold_ends_at: string | null
    hold_days_total: number | null
    hold_days_left: number | null
    earned_cents: number
    earned_points: number
    pending_cents: number
    pending_points: number
    plan: string | null
    via_redeem_code: boolean
    events: ReferralFriendEvent[]
}

export interface OwnerRedeemCodeRedemption {
    email: string
    redeemed_at: string
    grant_ends_at: string | null
    grant_active: boolean
    purchased_plan: string | null
    earned_cents: number
    pending_cents: number
}

export interface OwnerRedeemCode {
    code: string
    link: string
    redeem_kind: 'cloud' | 'lifetime'
    tier: 'plus' | 'pro' | 'max' | 'standard' | 'premium'
    points: number
    status: 'active' | 'used_up' | 'expired' | 'disabled'
    max_uses: number
    used_count: number
    remaining: number
    expires_at: string | null
    disabled_at: string | null
    created_at: string
    redemptions: OwnerRedeemCodeRedemption[]
}

export interface InviteSummary {
    code: string
    link: string
    /** Preferred Referral 2.0 share code/link (custom partner code if approved, else invite code). */
    primary_code?: string
    primary_link?: string
    code_disabled: boolean
    reward_points: number
    reward_usd: number
    /** Referral 2.0 terms; older Workers leave these out. */
    friend_discount_percent?: number
    commission_rate_percent?: number
    window_days?: number
    hold_days?: number
    origin?: 'application' | 'automatic'
    partner_status?: 'pending' | 'approved' | 'rejected' | null
    code_changeable_at?: string | null
    /** The Inviter's share of the Invitee's first payment, in percent. */
    inviter_rate_percent?: number
    /** Days after the Invitee's registration in which their first payment counts. */
    inviter_window_days?: number
    /** Days a refundable (Lifetime) payment's share waits before it is credited. */
    inviter_hold_days?: number
    rewards?: {
        pending_cents: number
        pending_points: number
        released_cents: number
        released_points: number
        payable_cents: number
        reserved_cents?: number
        in_review_cents: number
        in_review_count: number
        this_month_cents: number
        this_month_points: number
        currency: string
    }
    payout?: {
        method: ReferralPayoutMethod
        account: string | null
        billing_details: string | null
        minimum_cents: number
        terms_accepted: boolean
        terms_version: string | null
        points_per_usd: number
    }
    friends?: ReferralFriend[]
    redeem_codes?: OwnerRedeemCode[]
    /** True totals, even when `invitees` holds only the newest rows. */
    stats: { invited: number; qualified: number; points_earned: number; usd_earned: number }
    /** The newest Invites (the Worker returns at most 100). */
    invitees: {
        id: string
        email: string
        status: 'pending' | 'qualified' | 'revoked'
        reward_points: number
        reward_usd: number
        redeemed_at: string | null
        qualified_at: string | null
        inviter_state?: InviterState
        inviter_own_commission?: boolean
        inviter_payment_usd?: number | null
        inviter_commission_usd?: number | null
        inviter_paid_at?: string | null
    }[]
    redemption: {
        redeemed: boolean
        can_redeem: boolean
        can_redeem_for_upgrade?: boolean
        can_enter_code?: boolean
        /** True whenever this account can enter an owned/no-card Redeem code (even if already referred or on top plan). */
        can_enter_redeem_code?: boolean
        window_ends_at: string | null
        inviter: string | null
        status: 'pending' | 'qualified' | 'revoked' | null
        reward_points: number
        reward_usd: number
        historical_signup_reward_points?: number
        for_upgrade?: boolean
        friend_discount?: {
            eligible: boolean
            percent: number
            referrer_code: string | null
        }
    }
    unseen: { count: number; points: number; usd: number; rewards: InviteReward[] }
}

export type RedeemResult = WorkerResult<InviteRedemption> & { code: string }

// Any person's code an Invite link can carry (ADR 0278): an Invite code, an Affiliate code
// (`ken_moo`, up to 64 characters), a former one or a promotion code.
const REFERRAL_CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/

/**
 * The code an Invite link or the code field carries, as written: trimmed, the last path segment of
 * a pasted link without its query, and spaces taken out. Dashes and letter case stay, so two codes
 * that differ only by a dash never merge here; the Worker resolves the exact code first, then its
 * normalized form. `''` when it can't be a code.
 */
export function normalizeInviteCode(raw: unknown): string {
    if (typeof raw !== 'string') return ''
    let value = raw.trim()
    const slash = value.lastIndexOf('/')
    if (slash >= 0) value = value.slice(slash + 1)
    value = value.split(/[?#]/)[0].replace(/\s/g, '')
    return REFERRAL_CODE.test(value) ? value : ''
}

/**
 * The Worker route that records a signed-in visitor's latest click on an Invite link, for
 * last-click attribution across both tiers. It answers `{ recorded, tier? }`, and 401 without a
 * token, so the landing page calls it only with a session.
 */
export const INVITE_CLICK_PATH = '/api/invite/click'

/** Records the click, fire-and-forget; the landing page calls it only with marketing consent. */
export async function recordInviteClick(accessToken: string, code: string): Promise<void> {
    if (!accessToken || !code) return
    await workerPost(INVITE_CLICK_PATH, accessToken, { code }, { keepalive: true }).catch(() => null)
}

/** What the Worker pays unless its summary says otherwise (Referral 2.0). */
export const INVITER_TERMS = { ratePercent: 20, windowDays: 90, holdDays: 30, friendDiscountPercent: 10 }

/** `250000` → `250,000`. */
export function formatPoints(points: number, locale = 'en-US'): string {
    return new Intl.NumberFormat(locale).format(points)
}

/** `5` → `$5`, `2.5` → `$2.50`. */
export function formatRewardUsd(usd: number, locale = 'en-US'): string {
    const digits = Number.isInteger(usd) ? 0 : 2
    return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    }).format(usd)
}

/** The dollar total of several rewards, summed in cents so it never drifts. */
export function sumRewardsUsd(rewards: Pick<InviteReward, 'usd'>[]): number {
    return rewards.reduce((cents, reward) => cents + Math.round((Number(reward.usd) || 0) * 100), 0) / 100
}

/** The arrival notice's line for the rewards it announces. */
export function inviteArrivalMessage(rewards: InviteReward[], locale = 'en-US'): string {
    const total = formatRewardUsd(sumRewardsUsd(rewards), locale)
    const inviter = rewards.filter((reward) => reward.role === 'inviter')
    if (rewards.length === 1 && inviter.length === 1) return `You earned ${total}: ${inviter[0].email} made their first payment.`
    if (rewards.length === 1) return `Your ${total} invite reward has arrived.`
    if (inviter.length === rewards.length) return `You earned ${total}: ${rewards.length} people you invited made their first payment.`
    return `You earned ${total} in invite rewards.`
}

/** Where the Invitee's reward is paid out: the app, on a device new to Enconvo. */
export const INVITE_DEVICE_COPY = "a Mac, Windows PC, Linux PC or iPhone that's new to Enconvo"

/** Map a Worker invite refusal reason to a translatable website string, falling back to the Worker message. */
export function inviteRefusalMessage(result: { reason?: string; message?: string }): string {
    switch (result.reason) {
        case 'invalid_code':
            return 'Enter a valid code.'
        case 'already_redeemed':
            return "You've already redeemed this code."
        case 'not_found':
            return "This code doesn't exist."
        case 'code_disabled':
            return 'This code is no longer active.'
        case 'code_used':
            return 'All uses of this code have been claimed.'
        case 'code_expired':
            return 'This code has expired.'
        case 'own_code':
            return "You can't use your own code."
        case 'already_has_tier':
            return 'Your account already has this plan or a higher one.'
        case 'already_subscribed':
            return 'Your account already has an active Cloud subscription.'
        case 'already_licensed':
            return 'Your account already has this license or a higher one.'
        case 'email_not_eligible':
            return /alias/i.test(result.message ?? '')
                ? "Referral codes can't be used with an alias of an address that already has an account. Sign in with the email you use every day."
                : "Referral codes can't be used with a temporary or agent email address. Sign in with the email you use every day."
        case 'top_plan':
            return 'Referral codes work for a first purchase or an upgrade, and this account already has the top plan.'
        case 'first_purchase_only':
            return "This account has already bought Enconvo, so a friend's invite no longer applies."
        case 'window_closed':
            return 'Referral codes can be used only within the referral window.'
        case 'inviter_newer':
            return 'This referral code belongs to an account created after yours.'
        case 'unauthorized':
            return 'Please sign in first.'
        default:
            return result.message ?? ''
    }
}

/** Human-readable label for a plan key returned by Referral 2.0 friend timelines and Redeem codes. */
export function formatReferralPlan(plan: string | null | undefined): string {
    if (!plan) return ''
    switch (plan) {
        case 'standard':
            return 'Standard'
        case 'premium':
            return 'Premium'
        case 'teams':
            return 'Teams'
        case 'teams_seat':
            return 'Teams Seat'
        case 'starter':
        case 'starter_monthly':
            return 'Starter Monthly'
        case 'starter_yearly':
            return 'Starter Yearly'
        case 'plus':
        case 'monthly':
            return 'Plus Monthly'
        case 'yearly':
            return 'Plus Yearly'
        case 'pro':
        case 'pro_monthly':
            return 'Pro Monthly'
        case 'pro_yearly':
            return 'Pro Yearly'
        case 'max':
        case 'max_monthly':
            return 'Max Monthly'
        case 'max_yearly':
            return 'Max Yearly'
        default: {
            const words = plan.replace(/[_-]+/g, ' ').trim()
            return words ? words.charAt(0).toUpperCase() + words.slice(1) : ''
        }
    }
}

/** Translatable source string for a Referral 2.0 friend timeline event type. */
export const FRIEND_EVENT_LABEL: Record<ReferralFriendEventType, string> = {
    signed_up: 'Signed up',
    redeemed_code: 'Redeemed code',
    purchased: 'Purchased',
    renewed: 'Renewed',
    upgraded: 'Upgraded',
    released: 'Reward released',
    refunded: 'Refunded',
    disputed: 'Disputed',
    in_review: 'In review',
    historical_reward: 'Historical reward',
}

/** Filter Referral 2.0 friends for the All / Paid / Not yet chips (matching Worker `FriendStatus`). */
export function filterReferralFriends(
    friends: ReferralFriend[],
    filter: 'all' | 'paid' | 'unpaid'
): ReferralFriend[] {
    if (filter === 'paid') {
        return friends.filter(
            (f) => f.status === 'on_hold' || f.status === 'released' || f.status === 'in_review' || f.status === 'refunded'
        )
    }
    if (filter === 'unpaid') {
        return friends.filter((f) => f.status === 'pending_payment' || f.status === 'redeemed_code' || f.status === 'expired')
    }
    return friends
}

/** Format the reward delta of a friend timeline event, or null when the event carries no numeric reward. */
export function formatFriendEventDelta(
    ev: Pick<ReferralFriendEvent, 'reward_cents' | 'reward_points'>,
    isPoints: boolean,
    locale = 'en-US'
): string | null {
    if (isPoints && typeof ev.reward_points === 'number' && Number.isFinite(ev.reward_points)) {
        if (ev.reward_points === 0) return null
        const sign = ev.reward_points > 0 ? '+' : '−'
        return `${sign}${formatPoints(Math.abs(ev.reward_points), locale)} pts`
    }
    if (typeof ev.reward_cents === 'number' && Number.isFinite(ev.reward_cents) && ev.reward_cents !== 0) {
        const sign = ev.reward_cents > 0 ? '+' : '−'
        return `${sign}${formatRewardUsd(Math.abs(ev.reward_cents) / 100, locale)}`
    }
    return null
}

/** Whether the account referral section should accept referral codes (not just Redeem codes). */
export function canAcceptReferralCode(
    redemption: Pick<InviteSummary['redemption'], 'redeemed' | 'can_redeem' | 'can_redeem_for_upgrade' | 'can_enter_code'>
): boolean {
    if (redemption.can_enter_code) return true
    return !redemption.redeemed && Boolean(redemption.can_redeem || redemption.can_redeem_for_upgrade)
}

/** Whether the account referral section should show the code input (accepts referral codes and Redeem codes). */
export function canShowRedeemForm(
    redemption: Pick<
        InviteSummary['redemption'],
        'redeemed' | 'can_redeem' | 'can_redeem_for_upgrade' | 'can_enter_code' | 'can_enter_redeem_code'
    >
): boolean {
    if (redemption.can_enter_redeem_code) return true
    return canAcceptReferralCode(redemption)
}

/** The one wording for an automatic Redemption's outcome (site toast and landing page). */
export function describeRedeemOutcome(result: RedeemResult, _locale = 'en-US'): { title: string; body: string; retryNote?: string } {
    if (result.ok) {
        if (result.data.kind === 'redeem_code') {
            return {
                title: 'Code redeemed',
                body:
                    result.data.redeem_kind === 'cloud'
                        ? 'Your Cloud month is now active on your account.'
                        : 'Your lifetime license has been added to your account.',
            }
        }
        if (result.data.for_upgrade) {
            return {
                title: 'Referral code saved',
                body: 'Your code is saved and counts when you upgrade to a higher plan.',
            }
        }
        // Codex #19: only promise the first-purchase Friend discount when the server returns a
        // positive `friend_discount_percent` (old Worker `f2647a4` omits it; admin can set it to 0).
        const pct = typeof result.data.friend_discount_percent === 'number' ? result.data.friend_discount_percent : 0
        const days = result.data.window_days ?? INVITER_TERMS.windowDays
        return {
            title: 'Referral code saved',
            body:
                pct > 0
                    ? `You get ${pct}% off your first Lifetime license or Plus, Pro or Max plan within ${days} days, applied automatically at checkout.`
                    : 'Your referral code is saved on your account.',
        }
    }
    return {
        title: "We couldn't add this code",
        body: inviteRefusalMessage(result),
        ...(result.terminal ? {} : { retryNote: "We'll try again the next time you sign in." }),
    }
}

/** The Set-Cookie value the landing page sends for a valid code, carrying its original visit timestamp (Codex R2 #13). */
export function inviteCookieHeader(
    code: string,
    secure = process.env.NODE_ENV === 'production',
    visitedAtMs = Date.now()
): string {
    const value = Number.isFinite(visitedAtMs) && visitedAtMs > 0 ? `${code}|${Math.floor(visitedAtMs)}` : code
    return `${INVITE_COOKIE}=${value}; Path=/; Max-Age=${INVITE_COOKIE_MAX_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`
}

/** Parse `<code|visitedAtMs>` (or legacy plain `<code>`) from the `enconvo_invite` cookie. */
export function parseInviteCookieValue(raw: string): { code: string; visitedAt: number | null } {
    if (!raw) return { code: '', visitedAt: null }
    const sep = raw.indexOf('|')
    if (sep === -1) return { code: normalizeInviteCode(raw), visitedAt: null }
    const code = normalizeInviteCode(raw.slice(0, sep))
    const ts = Number(raw.slice(sep + 1))
    const visitedAt = Number.isFinite(ts) && ts > 0 ? ts : null
    return { code, visitedAt }
}

export function readInviteCookieInfo(): { code: string; visitedAt: number | null } {
    if (typeof document === 'undefined') return { code: '', visitedAt: null }
    const prefix = `${INVITE_COOKIE}=`
    const entry = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix))
    if (!entry) return { code: '', visitedAt: null }
    try {
        return parseInviteCookieValue(decodeURIComponent(entry.slice(prefix.length)))
    } catch {
        return { code: '', visitedAt: null }
    }
}

export function readInviteCookie(): string {
    return readInviteCookieInfo().code
}

export function clearInviteCookie() {
    if (typeof document === 'undefined') return
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${INVITE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`
}

/** Public (optionally signed-in): is this referral code live, and what is the friend discount? */
export function fetchInviteCode(code: string, signal?: AbortSignal, accessToken?: string) {
    return workerRequest<InviteCodeInfo>(`/api/invite/code/${encodeURIComponent(code)}`, {
        signal,
        ...(accessToken ? { headers: { accessToken } } : {}),
    })
}

export function redeemInvite(
    accessToken: string,
    code: string,
    source: InviteSource,
    options?: { visitor?: string | null; visitedAt?: number | null }
) {
    return workerPost<InviteRedemption>('/api/invite/redeem', accessToken, {
        code,
        source,
        ...(options?.visitor ? { visitor: options.visitor } : {}),
        ...(typeof options?.visitedAt === 'number' && Number.isFinite(options.visitedAt)
            ? { visited_at: options.visitedAt }
            : {}),
    })
}

export function getInviteSummary(accessToken: string) {
    return workerPost<InviteSummary>('/api/invite/summary', accessToken)
}

export function updateReferralPayoutMethod(
    accessToken: string,
    payload: {
        payout_method: ReferralPayoutMethod
        payout_account?: string
        billing_details?: string | null
        accept_terms?: boolean
        terms_version?: string
    }
) {
    return workerPost<{
        payout_method: ReferralPayoutMethod
        payout_account: string | null
        billing_details: string | null
        terms_accepted: boolean
        converted_payout?: { amount: number; points: number } | null
    }>('/api/affiliate/payout_method', accessToken, payload)
}

/**
 * Claim unseen rewards (claim first, then announce): the Worker marks them seen
 * and returns only the ids THIS call newly claimed. Announce those and nothing
 * else, so two open surfaces never show the same reward.
 */
export async function claimInviteRewards(accessToken: string, ids: string[]): Promise<string[] | null> {
    if (ids.length === 0) return []
    const result = await workerPost<{ ok: boolean; claimed?: unknown }>('/api/invite/seen', accessToken, { ids })
    if (!result.ok) return null
    const claimed = result.data.claimed
    // A Worker that does not report `claimed` proves nothing was claimed here: announce nothing.
    return Array.isArray(claimed) ? claimed.filter((id): id is string => typeof id === 'string') : []
}

let pendingRedeem: Promise<RedeemResult | null> | null = null
let lastRedeemOutcome: RedeemResult | null = null

/** The latest automatic Redemption outcome worth showing, for a page that mounts after it. */
export function getLastRedeemOutcome(): RedeemResult | null {
    return lastRedeemOutcome
}

/**
 * Redeem the code left by an Invite link, if any. Only `useInviteAutoRedeem`
 * calls this. Calls share one in-flight request, and the cookie is cleared on
 * success or a final refusal (kept for network errors, 5xx and 401 so a later
 * sign-in retries). `409 already_redeemed` (this account used a different code)
 * clears the cookie silently. Every other outcome is published through
 * INVITE_REDEEMED_EVENT. Resolves to null when there is nothing to redeem.
 */
export function redeemPendingInvite(accessToken: string | null | undefined): Promise<RedeemResult | null> {
    if (typeof window === 'undefined' || !accessToken) return Promise.resolve(null)
    if (pendingRedeem) return pendingRedeem
    const { code, visitedAt } = readInviteCookieInfo()
    if (!code) return Promise.resolve(null)
    const visitor = readAffiliateJourney()?.visitor ?? null

    pendingRedeem = redeemInvite(accessToken, code, 'link', { visitor, visitedAt })
        .then((result) => {
            if (result.ok || result.terminal) clearInviteCookie()
            const outcome: RedeemResult = { ...result, code }
            if (!result.ok && result.reason === 'already_redeemed') return outcome
            lastRedeemOutcome = outcome
            window.dispatchEvent(new CustomEvent(INVITE_REDEEMED_EVENT, { detail: outcome }))
            return outcome
        })
        .finally(() => {
            pendingRedeem = null
        })
    return pendingRedeem
}

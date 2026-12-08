// /redeem takes every code Enconvo hands out (CONTEXT.md "Trial code", "License code"). The
// Worker says which kind a code is: a License code puts a lifetime license on the signed-in
// account on the spot (a Teams code makes it the Team admin of the code's Seats); Trial codes
// activate directly or through Stripe, according to mode.

import { workerPost, workerRequest } from '@/lib/worker-api'
import type { TrialCheckout, TrialCodeInfo, TrialCodeStatus } from '@/lib/trial-code'

export type LicenseCodeTier = 'standard' | 'premium' | 'teams'
export type OwnedRedeemTier = 'plus' | 'pro' | 'max' | 'standard' | 'premium'
export type OwnedRedeemStatus = 'active' | 'used_up' | 'expired' | 'disabled'
export type OwnedViewerState = 'ok' | 'used_up' | 'has_plan' | 'redeemed' | 'own' | 'expired' | 'disabled'

export interface OwnedRedeemCodeInfo {
    owned: true
    kind: 'trial' | 'license'
    redeem_kind: 'cloud' | 'lifetime'
    code: string
    valid: boolean
    status: TrialCodeStatus
    owned_status: OwnedRedeemStatus
    viewer_state: OwnedViewerState
    tier: OwnedRedeemTier
    plan: OwnedRedeemTier
    points: number
    requires_card: false
    trial_days?: number
    duration_days?: number
    owner_name: string | null
    /** Public referral code/link of the owner (never owner email) so `used_up` can route into `/i/<code>`. */
    referrer_code?: string | null
    referrer_link?: string | null
    max_uses: number
    used_count: number
    remaining: number
    expires_at: string | null
    friend_discount_percent: number
    current_plan?: string | null
    has_paid_cloud?: boolean
    redeemed_at?: string | null
    grant_ends_at?: string | null
}

export interface LicenseCodeInfo {
    owned?: false
    code: string
    valid: boolean
    status: TrialCodeStatus
    tier: LicenseCodeTier
    points: number
    /** A Teams code's Seats */
    seats?: number
}

export type RedeemCodeInfo =
    | OwnedRedeemCodeInfo
    | ({ owned?: false; kind: 'trial' } & TrialCodeInfo)
    | ({ owned?: false; kind: 'license' } & LicenseCodeInfo)

export interface LicenseGrant {
    code: string
    tier: LicenseCodeTier
    points: number
    balance: number
    /** A Teams code's Seats */
    seats?: number
    owned?: boolean
    owner_name?: string | null
    friend_discount_percent?: number
}

export interface TrialGrant {
    kind: 'trial'
    tier?: 'plus' | 'pro' | 'max'
    plan?: 'plus' | 'pro' | 'max'
    points: number
    balance: number
    trial_days: number
    ends_at: string
    requires_card: false
    owned?: boolean
    owner_name?: string | null
    friend_discount_percent?: number
}

export type RedeemResult = ({ kind: 'license' } & LicenseGrant) | ({ kind: 'checkout' } & TrialCheckout) | TrialGrant

/**
 * The Worker's refusals of a Teams code. The page shows the Worker's message translated,
 * and a page ships only the translations named in its code (generate-i18n-message-map.mjs).
 */
export const TEAMS_CODE_REFUSALS = [
    "Your account already manages a team. A Teams code starts a new one, so redeem it with an account that isn't on a team.",
    "Your account has a Seat on another team. Ask that team's admin to unassign it, or redeem this code with an account that isn't on a team.",
] as const

export const LICENSES: Record<LicenseCodeTier, { name: string; devices: string; updates: string }> = {
    standard: { name: 'Standard', devices: '2 computers', updates: '1 year of free updates' },
    premium: { name: 'Premium', devices: 'Up to 3 computers', updates: 'Lifetime free updates' },
    teams: { name: 'Teams', devices: '1 per Seat', updates: 'Lifetime free updates' },
}

export const CLOUD_TIER_NAMES: Record<'plus' | 'pro' | 'max', string> = {
    plus: 'Plus',
    pro: 'Pro',
    max: 'Max',
}

export function fetchRedeemCode(code: string, signal?: AbortSignal, accessToken?: string) {
    return workerRequest<RedeemCodeInfo>(`/api/redeem_code/code/${encodeURIComponent(code)}`, {
        signal,
        ...(accessToken ? { headers: { accessToken } } : {}),
    })
}

/** Redeems a license, owned Redeem code, or no-card trial, or opens a card-required trial's Checkout. */
export function redeemCode(accessToken: string, code: string) {
    return workerPost<RedeemResult>('/api/redeem_code', accessToken, { code })
}

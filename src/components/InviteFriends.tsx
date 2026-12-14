import { I18nText } from '@/i18n/I18nText'
import { useI18n } from '@/i18n/I18nProvider'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Gift,
  X,
} from 'lucide-react'
import { useInviteRedeemed } from '@/lib/invite-auto-redeem'
import { AFFILIATE_TERMS_VERSION } from '@/lib/affiliate-program'
import {
  canAcceptReferralCode,
  canShowRedeemForm,
  claimInviteRewards,
  clearInviteCookie,
  filterReferralFriends,
  formatFriendEventDelta,
  formatPoints,
  formatReferralPlan,
  formatRewardUsd,
  FRIEND_EVENT_LABEL,
  getInviteSummary,
  INVITER_TERMS,
  inviteArrivalMessage,
  inviteRefusalMessage,
  normalizeInviteCode,
  redeemInvite,
  sumRewardsUsd,
  updateReferralPayoutMethod,
  type InviterState,
  type InviteReward,
  type InviteSummary,
  type OwnerRedeemCode,
  type ReferralFriend,
  type ReferralFriendStatus,
  type ReferralPayoutMethod,
} from '@/lib/invite'

const STATE_LABEL: Record<InviterState, string> = {
  pending_payment: 'Waiting for first purchase',
  on_hold: 'In refund window',
  earned: 'Released',
  refunded: 'Refunded',
  expired: 'No purchase in time',
  credited_to_affiliate: 'Another link',
  revoked: 'Revoked',
}

const STATE_CLASS: Record<InviterState, string> = {
  pending_payment: 'text-gray-400',
  on_hold: 'text-yellow-300',
  earned: 'text-green-400',
  refunded: 'text-gray-500',
  expired: 'text-gray-500',
  credited_to_affiliate: 'text-gray-500',
  revoked: 'text-red-400',
}

const FRIEND_STATUS_LABEL: Record<ReferralFriendStatus, string> = {
  pending_payment: 'Waiting for first purchase',
  on_hold: 'In refund window',
  released: 'Released',
  refunded: 'Refunded',
  in_review: 'In review',
  expired: 'Expired',
  redeemed_code: 'Redeemed code',
}

const FRIEND_STATUS_CLASS: Record<ReferralFriendStatus, string> = {
  pending_payment: 'text-gray-400',
  on_hold: 'text-yellow-300',
  released: 'text-green-400',
  refunded: 'text-gray-500',
  in_review: 'text-yellow-300',
  expired: 'text-gray-500',
  redeemed_code: 'text-blue-300',
}

const TIER_LABEL: Record<OwnerRedeemCode['tier'], string> = {
  plus: 'Plus · 1 month',
  pro: 'Pro · 1 month',
  max: 'Max · 1 month',
  standard: 'Standard · Lifetime',
  premium: 'Premium · Lifetime',
}

const STATUS_STATE = {
  pending: 'pending_payment',
  qualified: 'earned',
  revoked: 'revoked',
} as const

function formatDate(value: string | null | undefined, locale: string) {
  if (!value) return ''
  return new Date(value).toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatCents(cents: number, locale: string) {
  return formatRewardUsd(cents / 100, locale)
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const field = document.createElement('textarea')
    field.value = text
    field.setAttribute('readonly', '')
    field.style.position = 'fixed'
    field.style.opacity = '0'
    document.body.appendChild(field)
    field.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(field)
    return copied
  }
}

function withoutUnseen(summary: InviteSummary, ids: string[]): InviteSummary {
  const unseen = summary.unseen
  if (!unseen) return summary
  const rewards = unseen.rewards.filter((reward) => !ids.includes(reward.id))
  const removed = unseen.rewards.length - rewards.length
  return {
    ...summary,
    unseen: { ...unseen, rewards, count: Math.max(0, unseen.count - removed) },
  }
}

/** Account page Referral 2.0 section: link, rewards, payout switcher, friends, owned Redeem codes, and code entry. */
export default function InviteFriends({
  accessToken,
}: {
  accessToken: string
}) {
  const { t, locale } = useI18n()

  const [summary, setSummary] = useState<InviteSummary | null>(null)
  const [loadError, setLoadError] = useState('')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [friendFilter, setFriendFilter] = useState<'all' | 'paid' | 'unpaid'>('all')
  const [expandedFriend, setExpandedFriend] = useState<string | null>(null)
  const [payoutOpen, setPayoutOpen] = useState(false)
  const [detailCode, setDetailCode] = useState<OwnerRedeemCode | null>(null)
  const [codeInput, setCodeInput] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [redeemError, setRedeemError] = useState('')
  const [redeemNotice, setRedeemNotice] = useState('')
  const [arrival, setArrival] = useState<InviteReward[]>([])
  const loadId = useRef(0)
  const summaryToken = useRef('')
  const claiming = useRef(new Set<string>())

  const load = useCallback(async () => {
    const id = ++loadId.current
    setLoadError('')
    const result = await getInviteSummary(accessToken)
    if (id !== loadId.current) return
    if (result.ok) {
      summaryToken.current = accessToken
      setSummary(result.data)
    } else {
      setLoadError(result.message)
    }
  }, [accessToken])

  useEffect(() => {
    claiming.current = new Set()
    setArrival([])
    void load()
  }, [accessToken, load])

  useInviteRedeemed((outcome) => {
    if (outcome.ok) void load()
  })

  useEffect(() => {
    if (!summary || summaryToken.current !== accessToken) return
    const ids = (summary.unseen?.rewards ?? [])
      .map((reward) => reward.id)
      .filter((id) => !claiming.current.has(id))
    if (ids.length === 0) return
    const rewards = summary.unseen.rewards
    ids.forEach((id) => claiming.current.add(id))
    void claimInviteRewards(accessToken, ids).then((claimed) => {
      if (summaryToken.current !== accessToken) return
      if (claimed === null) {
        ids.forEach((id) => claiming.current.delete(id))
        return
      }
      setSummary((current) => (current ? withoutUnseen(current, ids) : current))
      const announced = rewards.filter((reward) => claimed.includes(reward.id))
      if (announced.length > 0) {
        setArrival((current) => [
          ...current,
          ...announced.filter(
            (reward) => !current.some((shown) => shown.id === reward.id)
          ),
        ])
      }
    })
  }, [summary, accessToken])

  useEffect(() => {
    if (!copiedKey) return
    const timer = setTimeout(() => setCopiedKey(null), 2000)
    return () => clearTimeout(timer)
  }, [copiedKey])

  const handleCopy = async (key: string, text: string) => {
    if (await copyText(text)) setCopiedKey(key)
  }

  const handleRedeem = async (event: FormEvent) => {
    event.preventDefault()
    const code = normalizeInviteCode(codeInput)
    if (!code) {
      setRedeemError('Enter a valid code.')
      return
    }
    setRedeeming(true)
    setRedeemError('')
    setRedeemNotice('')
    const result = await redeemInvite(accessToken, code, 'code')
    setRedeeming(false)
    if (!result.ok) {
      setRedeemError(inviteRefusalMessage(result))
      return
    }
    clearInviteCookie()
    setCodeInput('')
    if (result.data.kind === 'redeem_code') {
      setRedeemNotice(
        result.data.redeem_kind === 'cloud'
          ? 'Your Cloud month is now active on your account.'
          : 'Your lifetime license has been added to your account.'
      )
    } else if (result.data.for_upgrade) {
      setRedeemNotice('Your code is saved and counts when you upgrade to a higher plan.')
    } else if ((result.data.friend_discount_percent ?? 0) > 0) {
      setRedeemNotice('Referral code saved. Your first-purchase friend discount is active.')
    } else {
      setRedeemNotice('Your referral code is saved on your account.')
    }
    await load()
  }

  const hasNewReward = arrival.length > 0 || (summary?.unseen?.count ?? 0) > 0

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xl font-semibold">
          <I18nText
            source={'Referrals{p0}'}
            values={{
              p0: hasNewReward && (
                <span
                  className="h-2 w-2 flex-none rounded-full bg-signal-red"
                  aria-label={t('New referral reward')}
                />
              ),
            }}
          />
        </h3>
        <Link
          href="/affiliate/terms"
          className="text-xs text-gray-400 underline decoration-white/20 underline-offset-4 hover:text-white"
        >
          {t('Referral rules')}
        </Link>
      </div>

      {!summary && !loadError && (
        <div className="animate-pulse space-y-4">
          <div className="h-4 w-3/4 rounded bg-gray-800"></div>
          <div className="h-10 rounded bg-gray-800"></div>
          <div className="h-10 rounded bg-gray-800"></div>
        </div>
      )}

      {!summary && loadError && (
        <div className="flex items-center gap-3 text-sm">
          <span className="text-red-400" role="status">
            {t(loadError)}
          </span>
          <button
            onClick={() => void load()}
            className="rounded-md bg-gray-800 px-3 py-1 text-sm text-gray-200 transition-colors hover:bg-gray-700"
          >
            {t('Retry')}
          </button>
        </div>
      )}

      {summary &&
        (() => {
          // Codex #19: only display the Friend discount promise when the Worker confirms a positive percent.
          const friendDiscountPercent =
            typeof summary.friend_discount_percent === 'number' &&
            summary.friend_discount_percent > 0
              ? summary.friend_discount_percent
              : 0
          const ratePercent =
            summary.commission_rate_percent ??
            summary.inviter_rate_percent ??
            INVITER_TERMS.ratePercent
          const windowDays =
            summary.window_days ??
            summary.inviter_window_days ??
            INVITER_TERMS.windowDays
          const holdDays =
            summary.hold_days ??
            summary.inviter_hold_days ??
            INVITER_TERMS.holdDays
          const payoutMethod: ReferralPayoutMethod =
            summary.payout?.method ?? 'points'
          const isPoints = payoutMethod === 'points'
          const pendingCents = summary.rewards?.pending_cents ?? 0
          const pendingPoints = summary.rewards?.pending_points ?? 0
          const releasedCents =
            summary.rewards?.released_cents ??
            Math.round(summary.stats.usd_earned * 100)
          const releasedPoints =
            summary.rewards?.released_points ?? summary.stats.points_earned
          const friends = summary.friends
          const redeemCodes = summary.redeem_codes ?? []
          const { redemption } = summary
          const historicalPoints =
            redemption.historical_signup_reward_points ??
            (redemption.status === 'qualified' && redemption.reward_points > 0
              ? redemption.reward_points
              : 0)

          const filteredFriends = filterReferralFriends(friends ?? [], friendFilter)
          const shareCode = summary.primary_code || summary.code
          const shareLink = summary.primary_link || summary.link
          const acceptsReferral = canAcceptReferralCode(redemption)

          return (
            <div className="space-y-5">
              {arrival.length > 0 && (
                <div
                  className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-3"
                  role="status"
                >
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 flex-none text-green-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">
                      <I18nText
                        source={'+{p0} in Cloud points'}
                        values={{
                          p0: formatRewardUsd(sumRewardsUsd(arrival), locale),
                        }}
                      />
                    </p>
                    <p className="mt-0.5 text-gray-400">
                      {t(inviteArrivalMessage(arrival, locale))}
                    </p>
                  </div>
                  <button
                    onClick={() => setArrival([])}
                    className="flex-none rounded-md p-1 text-gray-500 transition-colors hover:text-gray-300"
                    aria-label={t('Dismiss')}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Hero terms summary */}
              <div className="grid gap-3 sm:grid-cols-2">
                {friendDiscountPercent > 0 && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div className="text-xs text-gray-400">
                      {t('Friends get')}
                    </div>
                    <div className="mt-1 text-lg font-semibold text-white">
                      {t('{p0}% off first purchase', {
                        p0: friendDiscountPercent,
                      })}
                    </div>
                    <div className="mt-0.5 text-xs text-gray-500">
                      {t(
                        'Lifetime license or first period of Cloud within {p0} days',
                        { p0: windowDays }
                      )}
                    </div>
                  </div>
                )}
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="text-xs text-gray-400">{t('You earn')}</div>
                  <div className="mt-1 text-lg font-semibold text-white">
                    {t('{p0}% of every payment', { p0: ratePercent })}
                  </div>
                  <div className="mt-0.5 text-xs text-gray-500">
                    {t(
                      'First purchase, Cloud renewals & upgrades · Cloud same day, Lifetime after {p0}d',
                      { p0: holdDays }
                    )}
                  </div>
                </div>
              </div>

              {summary.code_disabled && (
                <div
                  className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-3 text-sm text-yellow-200"
                  role="status"
                >
                  {t(
                    "Your referral code is no longer active, so new friends can't use it."
                  )}
                </div>
              )}

              {/* Share link and code */}
              <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
                <div>
                  <label className="block text-sm text-gray-400">
                    {t('Referral code')}
                  </label>
                  <div className="mt-1 flex items-center justify-between gap-2 rounded-md bg-gray-800 p-3">
                    <span
                      dir="ltr"
                      className={`font-mono tracking-wider ${
                        summary.code_disabled
                          ? 'text-gray-500 line-through'
                          : ''
                      }`}
                    >
                      {shareCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy('code', shareCode)}
                      disabled={summary.code_disabled}
                      className="text-sm text-blue-400 hover:text-blue-300 disabled:text-gray-500"
                    >
                      {copiedKey === 'code' ? t('Copied') : t('Copy')}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm text-gray-400">
                    {t('Referral link')}
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <div
                      dir="ltr"
                      className={`min-w-0 flex-1 truncate rounded-md bg-gray-800 p-3 text-start ${
                        summary.code_disabled ? 'text-gray-500' : ''
                      }`}
                    >
                      {shareLink}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy('link', shareLink)}
                      disabled={summary.code_disabled}
                      className="flex-none rounded-md bg-blue-500 px-4 py-3 text-sm text-white transition-colors hover:bg-blue-600 disabled:opacity-50 disabled:hover:bg-blue-500"
                    >
                      {copiedKey === 'link' ? t('Copied') : t('Copy link')}
                    </button>
                  </div>
                </div>
              </div>

              {/* Rewards & payout method */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                  <div className="text-xs text-gray-500">{t('Pending')}</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums">
                    {formatCents(pendingCents, locale)}
                  </div>
                  {isPoints && pendingPoints > 0 && (
                    <div className="text-xs text-gray-500 tabular-nums">
                      {t('{p0} pts', {
                        p0: formatPoints(pendingPoints, locale),
                      })}
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                  <div className="text-xs text-gray-500">{t('Released')}</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums">
                    {formatCents(releasedCents, locale)}
                  </div>
                  {(summary.rewards?.reserved_cents ?? 0) > 0 && (
                    <div className="text-xs text-blue-300/80 tabular-nums">
                      {t('{p0} processing', {
                        p0: formatCents(
                          summary.rewards?.reserved_cents ?? 0,
                          locale
                        ),
                      })}
                    </div>
                  )}
                  {isPoints && releasedPoints > 0 && (
                    <div className="text-xs text-gray-500 tabular-nums">
                      {t('{p0} pts', {
                        p0: formatPoints(releasedPoints, locale),
                      })}
                    </div>
                  )}
                </div>
                <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-white/[0.025] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-gray-500">
                      {t('Payout method')}
                    </span>
                    {summary.payout && (
                      <button
                        type="button"
                        onClick={() => setPayoutOpen(true)}
                        className="text-xs text-blue-400 hover:text-blue-300"
                      >
                        {t('Change')}
                      </button>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-semibold">
                    {payoutMethod === 'points'
                      ? t('Cloud points')
                      : payoutMethod === 'paypal'
                      ? 'PayPal'
                      : 'Wise'}
                  </div>
                  <div className="text-xs text-gray-500">
                    {payoutMethod === 'points'
                      ? t('Automatic on release · no minimum')
                      : summary.payout?.account
                      ? summary.payout.account
                      : t('$50 minimum · monthly')}
                  </div>
                </div>
              </div>

              {/* Owned multi-use Redeem codes (hidden when none issued) */}
              {redeemCodes.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Gift className="h-4 w-4 text-blue-400" aria-hidden="true" />
                      {t('Your Redeem codes')}
                    </h4>
                    <span className="text-xs text-gray-500">
                      {t('Share with friends — cannot be used on your own account')}
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {redeemCodes.map((rc) => {
                      const pct =
                        rc.max_uses > 0
                          ? Math.min(100, Math.round((rc.used_count / rc.max_uses) * 100))
                          : 0
                      const codeCopied = copiedKey === `rc-code:${rc.code}`
                      const linkCopied = copiedKey === `rc-link:${rc.code}`
                      return (
                        <div
                          key={rc.code}
                          className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold text-white">
                                {t(TIER_LABEL[rc.tier])}
                              </div>
                              <div className="text-xs text-gray-500">
                                {rc.expires_at
                                  ? t('Expires {p0}', {
                                      p0: formatDate(rc.expires_at, locale),
                                    })
                                  : t('No expiry')}
                              </div>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                                rc.status === 'active'
                                  ? 'bg-green-500/15 text-green-300'
                                  : 'bg-white/10 text-gray-400'
                              }`}
                            >
                              {rc.status === 'active'
                                ? t('{p0} left', { p0: rc.remaining })
                                : rc.status === 'used_up'
                                ? t('Used up')
                                : rc.status === 'expired'
                                ? t('Expired')
                                : t('Disabled')}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-white/15 bg-black/20 px-3 py-2">
                            <span
                              dir="ltr"
                              className="font-mono text-sm font-semibold tracking-wider text-white tabular-nums"
                            >
                              {rc.code}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy(`rc-code:${rc.code}`, rc.code)
                              }
                              className="text-xs text-blue-400 hover:text-blue-300"
                            >
                              {codeCopied ? t('Copied') : t('Copy')}
                            </button>
                          </div>

                          <div className="space-y-1">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-blue-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-xs text-gray-500 tabular-nums">
                              <span>
                                {t('{p0} / {p1} claimed', {
                                  p0: rc.used_count,
                                  p1: rc.max_uses,
                                })}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy(`rc-link:${rc.code}`, rc.link)
                              }
                              className="flex-1 rounded-lg bg-blue-500/15 px-3 py-1.5 text-xs font-medium text-blue-300 transition-colors hover:bg-blue-500/25"
                            >
                              {linkCopied ? t('Copied') : t('Copy link')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDetailCode(rc)}
                              className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-gray-200 transition-colors hover:bg-white/[0.08]"
                            >
                              {t('Details')}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Friends list (Referral 2.0 expandable list, or legacy fallback) */}
              {friends && friends.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-white">
                      {t('Friends ({p0})', { p0: friends.length })}
                    </h4>
                    <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-0.5 text-xs">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'paid', label: 'Paid' },
                          { id: 'unpaid', label: 'Not yet' },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setFriendFilter(chip.id)}
                          className={`rounded-md px-2.5 py-1 transition-colors ${
                            friendFilter === chip.id
                              ? 'bg-white/15 font-medium text-white'
                              : 'text-gray-400 hover:text-gray-200'
                          }`}
                        >
                          {t(chip.label)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.025]">
                    {filteredFriends.map((friend) => {
                      const open = expandedFriend === friend.id
                      const rewardCents =
                        friend.earned_cents > 0
                          ? friend.earned_cents
                          : friend.pending_cents
                      return (
                        <li key={friend.id} className="text-sm">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedFriend(open ? null : friend.id)
                            }
                            className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start hover:bg-white/[0.03]"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-gray-200">
                                {friend.initial}
                              </span>
                              <div className="min-w-0">
                                <div
                                  dir="ltr"
                                  className="truncate text-start text-gray-200"
                                >
                                  {friend.email}
                                </div>
                                {friend.status === 'on_hold' &&
                                  friend.hold_days_left !== null && (
                                    <div className="mt-1 space-y-1">
                                      <div className="text-xs text-yellow-300/80 tabular-nums">
                                        {t('Releases in {p0} days', {
                                          p0: friend.hold_days_left,
                                        })}
                                      </div>
                                      {friend.hold_days_total !== null &&
                                        friend.hold_days_total > 0 && (
                                          <div className="h-1 w-28 overflow-hidden rounded-full bg-white/10">
                                            <div
                                              className="h-full rounded-full bg-yellow-300/80"
                                              style={{
                                                width: `${Math.min(
                                                  100,
                                                  Math.max(
                                                    5,
                                                    Math.round(
                                                      ((friend.hold_days_total -
                                                        friend.hold_days_left) /
                                                        friend.hold_days_total) *
                                                        100
                                                    )
                                                  )
                                                )}%`,
                                              }}
                                            />
                                          </div>
                                        )}
                                    </div>
                                  )}
                              </div>
                            </div>
                            <div className="flex flex-none items-center gap-2.5 text-xs">
                              <span
                                className={
                                  FRIEND_STATUS_CLASS[friend.status] ??
                                  'text-gray-400'
                                }
                              >
                                {t(
                                  FRIEND_STATUS_LABEL[friend.status] ??
                                    friend.status
                                )}
                              </span>
                              {rewardCents > 0 && (
                                <span className="font-medium text-white tabular-nums">
                                  +{formatCents(rewardCents, locale)}
                                </span>
                              )}
                              {open ? (
                                <ChevronUp className="h-4 w-4 text-gray-500" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-gray-500" />
                              )}
                            </div>
                          </button>
                          {open && friend.events.length > 0 && (
                            <div className="border-t border-white/5 bg-black/20 px-4 py-2.5 text-xs text-gray-400">
                              <ul className="space-y-1.5">
                                {friend.events.map((ev, idx) => {
                                  const label = t(
                                    FRIEND_EVENT_LABEL[ev.type] ?? ev.type
                                  )
                                  const planName = formatReferralPlan(ev.plan)
                                  const delta = formatFriendEventDelta(
                                    ev,
                                    isPoints,
                                    locale
                                  )
                                  return (
                                    <li
                                      key={`${ev.at}-${idx}`}
                                      className="flex items-center justify-between gap-3"
                                    >
                                      <span>
                                        {planName
                                          ? `${label} · ${planName}`
                                          : label}
                                        {delta ? ` (${delta})` : ''}
                                      </span>
                                      <span className="text-gray-500 tabular-nums">
                                        {formatDate(ev.at, locale)}
                                      </span>
                                    </li>
                                  )
                                })}
                              </ul>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : (
                summary.invitees.length > 0 && (
                  <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.025]">
                    {summary.invitees.map((invitee) => {
                      const state =
                        invitee.inviter_state &&
                        invitee.inviter_state in STATE_LABEL
                          ? invitee.inviter_state
                          : STATUS_STATE[invitee.status]
                      const isOwnCommission =
                        state === 'credited_to_affiliate' &&
                        invitee.inviter_own_commission === true
                      const commission =
                        isOwnCommission &&
                        typeof invitee.inviter_commission_usd === 'number' &&
                        invitee.inviter_commission_usd > 0
                          ? formatRewardUsd(
                              invitee.inviter_commission_usd,
                              locale
                            )
                          : null
                      return (
                        <li
                          key={invitee.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                        >
                          <span
                            dir="ltr"
                            className="min-w-0 truncate text-gray-200"
                          >
                            {invitee.email}
                          </span>
                          <span className="flex-none text-xs">
                            <span
                              className={
                                isOwnCommission
                                  ? 'text-green-400'
                                  : STATE_CLASS[state]
                              }
                            >
                              {isOwnCommission
                                ? commission
                                  ? `${t('Commission')} · +${commission}`
                                  : t('Commission')
                                : t(STATE_LABEL[state])}
                            </span>
                            <span className="ms-2 text-gray-500">
                              {formatDate(
                                (isOwnCommission && invitee.inviter_paid_at) ||
                                  invitee.qualified_at ||
                                  invitee.redeemed_at,
                                locale
                              )}
                            </span>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )
              )}

              {/* Active friend discount & historical signup reward */}
              {redemption.friend_discount?.eligible &&
                redemption.friend_discount.percent > 0 && (
                  <p className="text-sm text-green-300" role="status">
                    {t(
                      'Friend discount −{p0}% is active on your account and applies automatically to your first Lifetime license or Plus, Pro or Max plan.',
                      { p0: redemption.friend_discount.percent }
                    )}
                  </p>
                )}

              {historicalPoints > 0 && (
                <p className="text-xs text-gray-500">
                  {t(
                    'Historical signup reward: {p0} Cloud points remain in your balance.',
                    { p0: formatPoints(historicalPoints, locale) }
                  )}
                </p>
              )}

              {/* Code entry box (referral codes + owned Redeem codes) */}
              {canShowRedeemForm(redemption) && (
                <form onSubmit={handleRedeem}>
                  <label
                    htmlFor="invite-code"
                    className="block text-sm text-gray-400"
                  >
                    {acceptsReferral
                      ? t('Have a referral or Redeem code?')
                      : t('Have a Redeem code?')}
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      id="invite-code"
                      dir="ltr"
                      value={codeInput}
                      onChange={(event) => {
                        setCodeInput(event.target.value)
                        setRedeemError('')
                        setRedeemNotice('')
                      }}
                      placeholder={t('Enter code')}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      className="min-w-0 flex-1 rounded-md border border-transparent bg-gray-800 p-3 font-mono uppercase tracking-wider placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-gray-500 focus:border-blue-500/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={redeeming || !codeInput.trim()}
                      className="flex-none rounded-md bg-blue-500 px-4 py-3 text-sm text-white transition-colors hover:bg-blue-600 disabled:opacity-50 disabled:hover:bg-blue-500"
                    >
                      {redeeming ? t('Redeeming…') : t('Redeem')}
                    </button>
                  </div>
                  {redeemError && (
                    <p className="mt-2 text-xs text-red-400" role="status">
                      {t(redeemError)}
                    </p>
                  )}
                  {redeemNotice && (
                    <p className="mt-2 text-xs text-green-400" role="status">
                      {t(redeemNotice)}
                    </p>
                  )}
                </form>
              )}

              {/* Partner footer link */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-gray-400">
                <span>
                  <I18nText
                    source={
                      'Want a custom promo code or higher commission rate? {p0}'
                    }
                    values={{
                      p0: (
                        <Link
                          href="/affiliate"
                          className="text-blue-400 hover:text-blue-300"
                        >
                          {t('Apply to become a partner')}
                        </Link>
                      ),
                    }}
                  />
                </span>
              </div>

              {payoutOpen && summary.payout && (
                <PayoutMethodDialog
                  accessToken={accessToken}
                  payout={summary.payout}
                  payableCents={summary.rewards?.payable_cents ?? 0}
                  onClose={() => setPayoutOpen(false)}
                  onSaved={() => {
                    setPayoutOpen(false)
                    void load()
                  }}
                />
              )}

              {detailCode && (
                <RedeemCodeDetailDialog
                  code={detailCode}
                  onClose={() => setDetailCode(null)}
                />
              )}
            </div>
          )
        })()}
    </div>
  )
}

function PayoutMethodDialog({
  accessToken,
  payout,
  payableCents,
  onClose,
  onSaved,
}: {
  accessToken: string
  payout: NonNullable<InviteSummary['payout']>
  payableCents: number
  onClose: () => void
  onSaved: () => void
}) {
  const { t, locale } = useI18n()
  const existingLines = (payout.billing_details ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const [method, setMethod] = useState<ReferralPayoutMethod>(payout.method)
  const [account, setAccount] = useState(payout.account ?? '')
  const [recipientName, setRecipientName] = useState(existingLines[0] ?? '')
  const [country, setCountry] = useState(existingLines.slice(1).join(', '))
  const [acceptTerms, setAcceptTerms] = useState(payout.terms_accepted)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const needsCashDetails = method === 'paypal' || method === 'wise'
  const needsTerms = needsCashDetails && !payout.terms_accepted
  const canSave =
    !saving &&
    (!needsCashDetails || account.trim().includes('@')) &&
    (!needsTerms || acceptTerms)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError('')
    const billingLines = [recipientName.trim(), country.trim()].filter(Boolean)
    const billingDetails = billingLines.join('\n')
    const result = await updateReferralPayoutMethod(accessToken, {
      payout_method: method,
      ...(needsCashDetails
        ? {
            payout_account: account.trim(),
            billing_details: billingDetails || null,
          }
        : {}),
      ...(needsTerms
        ? { accept_terms: true, terms_version: AFFILIATE_TERMS_VERSION }
        : {}),
    })
    setSaving(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    onSaved()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-gray-900 p-5 text-white shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h4 className="text-base font-semibold">{t('Payout method')}</h4>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Dismiss')}
            className="rounded-md p-1 text-gray-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          {(
            [
              {
                id: 'points',
                title: t('Cloud points'),
                desc: t(
                  'Automatic on release ($1 = 50,000 points), no minimum, no forms.'
                ),
              },
              {
                id: 'paypal',
                title: 'PayPal',
                desc: t('$50 minimum, paid monthly on the 1st.'),
              },
              {
                id: 'wise',
                title: 'Wise',
                desc: t('$50 minimum, paid monthly on the 1st.'),
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMethod(opt.id)}
              className={`flex w-full flex-col rounded-xl border p-3 text-start transition-colors ${
                method === opt.id
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
              }`}
            >
              <span className="text-sm font-medium">{opt.title}</span>
              <span className="mt-0.5 text-xs text-gray-400">{opt.desc}</span>
            </button>
          ))}
        </div>

        {needsCashDetails && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-gray-400">
                {method === 'paypal' ? t('PayPal email') : t('Wise email')}
              </label>
              <input
                type="email"
                dir="ltr"
                required
                value={account}
                onChange={(event) => setAccount(event.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border border-white/10 bg-gray-800 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-gray-400">
                  {t('Recipient name (optional)')}
                </label>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(event) => setRecipientName(event.target.value)}
                  maxLength={120}
                  placeholder={t('Full name or company')}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-gray-800 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-400">
                  {t('Country (optional)')}
                </label>
                <input
                  type="text"
                  value={country}
                  onChange={(event) => setCountry(event.target.value)}
                  maxLength={120}
                  placeholder={t('Country or region')}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-gray-800 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
            {needsTerms && (
              <label className="flex items-start gap-2.5 text-xs text-gray-300">
                <input
                  type="checkbox"
                  checked={acceptTerms}
                  onChange={(event) => setAcceptTerms(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 bg-gray-800 text-blue-500"
                />
                <span>
                  <I18nText
                    source={'I agree to the {p0} for cash payouts.'}
                    values={{
                      p0: (
                        <Link
                          href="/affiliate/terms"
                          target="_blank"
                          className="text-blue-400 underline"
                        >
                          {t('Referral terms')}
                        </Link>
                      ),
                    }}
                  />
                </span>
              </label>
            )}
          </div>
        )}

        <p className="text-xs leading-5 text-gray-400">
          {method === 'points' && payout.method !== 'points' && payableCents > 0
            ? t(
                'Switching to Cloud points converts your {p0} unpaid cash balance to Cloud points immediately.',
                { p0: formatCents(payableCents, locale) }
              )
            : t(
                'Switching to cash applies to rewards released afterwards. Cloud points already credited stay as points.'
              )}
        </p>

        {error && (
          <p role="alert" className="text-xs text-red-400">
            {t(error)}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-gray-300 hover:bg-white/5"
          >
            {t('Cancel')}
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="rounded-lg bg-blue-500 px-4 py-2 text-xs font-medium text-white hover:bg-blue-600 disabled:opacity-50"
          >
            {saving ? t('Saving…') : t('Save')}
          </button>
        </div>
      </form>
    </div>
  )
}

function RedeemCodeDetailDialog({
  code,
  onClose,
}: {
  code: OwnerRedeemCode
  onClose: () => void
}) {
  const { t, locale } = useI18n()
  const [copied, setCopied] = useState(false)

  const copyLink = async () => {
    if (await copyText(code.link)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-white/10 bg-gray-900 p-5 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h4 className="text-base font-semibold">
              {t(TIER_LABEL[code.tier])}
            </h4>
            <p className="mt-0.5 text-xs text-gray-400 tabular-nums">
              <span dir="ltr" className="font-mono text-gray-200">
                {code.code}
              </span>{' '}
              ·{' '}
              {t('{p0} / {p1} claimed', {
                p0: code.used_count,
                p1: code.max_uses,
              })}
              {code.expires_at &&
                ` · ${t('Expires {p0}', {
                  p0: formatDate(code.expires_at, locale),
                })}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Dismiss')}
            className="rounded-md p-1 text-gray-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs">
          <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-gray-300">
            {code.link}
          </span>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="inline-flex items-center gap-1 rounded-md bg-blue-500/20 px-2.5 py-1 text-blue-300 hover:bg-blue-500/30"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t('Copied') : t('Copy link')}
          </button>
        </div>

        <div>
          <h5 className="mb-2 text-xs font-medium text-gray-400">
            {t('Who redeemed')}
          </h5>
          {code.redemptions.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-center text-xs text-gray-500">
              {t('No one has redeemed this code yet.')}
            </p>
          ) : (
            <ul className="max-h-56 divide-y divide-white/10 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.02]">
              {code.redemptions.map((r, idx) => (
                <li
                  key={`${r.email}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div dir="ltr" className="truncate text-gray-200">
                      {r.email}
                    </div>
                    <div className="text-gray-500">
                      {r.purchased_plan
                        ? t('Bought {p0}', { p0: r.purchased_plan })
                        : code.redeem_kind === 'cloud' && r.grant_ends_at
                        ? t('Active until {p0}', {
                            p0: formatDate(r.grant_ends_at, locale),
                          })
                        : t('Claimed')}
                    </div>
                  </div>
                  <div className="flex-none text-end tabular-nums">
                    {r.earned_cents > 0 && (
                      <div className="font-medium text-green-400">
                        +{formatCents(r.earned_cents, locale)}
                      </div>
                    )}
                    {r.pending_cents > 0 && r.earned_cents === 0 && (
                      <div className="font-medium text-yellow-300">
                        +{formatCents(r.pending_cents, locale)}
                      </div>
                    )}
                    <div className="text-gray-500">
                      {formatDate(r.redeemed_at, locale)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

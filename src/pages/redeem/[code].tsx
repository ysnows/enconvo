import { I18nText } from '@/i18n/I18nText'
import { countKey } from '@/i18n/locale'
import { withI18nProps } from '@/i18n/server'
import { useI18n } from '@/i18n/I18nProvider'
import { useEffect, useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import type { GetServerSideProps } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { AlertCircle, ArrowRight, BadgeCheck, Check, Copy, Gift, Loader2 } from 'lucide-react'
import { Footer } from '@/components/Footer'
import {
  metaLabel,
  primaryButton,
  secondaryButton,
} from '@/components/landing-styles'
import { SiteNav } from '@/components/SiteNav'
import { SITE_URL } from '@/data/siteMetadata'
import { authCookieOptions, LEGACY_AUTH_COOKIE } from '@/lib/auth-cookie'
import { supabase } from '@/lib/supabase'
import { trackEvent } from '@/lib/analytics'
import {
  CLOUD_TIER_NAMES,
  fetchRedeemCode,
  LICENSES,
  redeemCode,
  type LicenseCodeTier,
  type OwnedRedeemTier,
  type OwnedViewerState,
  type RedeemCodeInfo,
} from '@/lib/redeem-code'
import {
  formatTrialCode,
  normalizeTrialCode,
  unavailableCopy,
  type TrialCodeStatus,
} from '@/lib/trial-code'

// "unknown" = the Worker could not be reached while rendering; the browser asks again.
type PageStatus = TrialCodeStatus | 'unknown'

type CodeKind = RedeemCodeInfo['kind']

interface OwnedMeta {
  redeemKind: 'cloud' | 'lifetime'
  tier: OwnedRedeemTier
  viewerState: OwnedViewerState
  ownerName: string | null
  referrerCode: string | null
  referrerLink: string | null
  maxUses: number
  usedCount: number
  remaining: number
  expiresAt: string | null
  friendDiscountPercent: number
  currentPlan: string | null
  hasPaidCloud?: boolean
  redeemedAt: string | null
  grantEndsAt: string | null
}

interface RedeemPageProps {
  code: string
  kind: CodeKind
  status: PageStatus
  trialDays: number
  priceUsd: number
  tier: LicenseCodeTier
  points: number
  /** A Teams code's Seats, 0 for any other code */
  seats: number
  requiresCard: boolean
  owned: OwnedMeta | null
}

const LOOKUP_TIMEOUT_MS = 3500
const DEFAULT_TRIAL_DAYS = 30
/** A Cloud Redeem code longer than this many days gets its points again each month (ADR 0360). */
const MONTHLY_POINTS_MIN_DAYS = 31
const DEFAULT_PRICE_USD = 10
const DEFAULT_LICENSE_POINTS = 50_000

const paperPrimary =
  'inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#1C1B19] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#33312D] disabled:opacity-60'
const paperSecondary =
  'inline-flex h-12 items-center justify-center gap-2 rounded-[10px] border border-[#1C1B19] bg-transparent px-5 text-[15px] font-semibold text-[#1C1B19] transition-colors hover:bg-[#1C1B19]/[0.05]'

/** Refusals that mean a single-use code itself can't be redeemed any more. */
const STATUS_BY_REASON: Record<string, TrialCodeStatus> = {
  code_used: 'used',
  code_disabled: 'disabled',
  code_expired: 'expired',
  not_found: 'not_found',
}

/** Refusals that map directly to an owned Redeem code viewer state. */
const OWNED_VIEWER_BY_REASON: Record<string, OwnedViewerState> = {
  own_code: 'own',
  already_redeemed: 'redeemed',
  already_has_tier: 'has_plan',
  already_subscribed: 'has_plan',
  code_used: 'used_up',
  code_expired: 'expired',
  code_disabled: 'disabled',
}

function hasAuthCookie(cookies: Partial<Record<string, string>> | undefined): boolean {
  if (!cookies) return false
  return Object.keys(cookies).some((name) =>
    name.replace(/^__Host-/, '').startsWith(LEGACY_AUTH_COOKIE)
  )
}

export const getServerSideProps: GetServerSideProps<RedeemPageProps> =
  withI18nProps(async (ctx) => {
    const { params, res } = ctx
    const code = normalizeTrialCode(
      typeof params?.code === 'string' ? params.code : ''
    )
    const props: RedeemPageProps = {
      code: code ? formatTrialCode(code) : '',
      kind: 'trial',
      status: code ? 'unknown' : 'not_found',
      trialDays: DEFAULT_TRIAL_DAYS,
      priceUsd: DEFAULT_PRICE_USD,
      tier: 'standard',
      points: DEFAULT_LICENSE_POINTS,
      seats: 0,
      requiresCard: true,
      owned: null,
    }

    let accessToken: string | undefined
    if (ctx.req && hasAuthCookie(ctx.req.cookies)) {
      try {
        const serverSupabase = createServerSupabaseClient(ctx, {
          cookieOptions: authCookieOptions,
        })
        const { data } = await serverSupabase.auth.getSession()
        accessToken = data.session?.access_token
      } catch {}
    }

    if (code) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS)
      const result = await fetchRedeemCode(code, controller.signal, accessToken)
      clearTimeout(timer)
      if (result.ok) Object.assign(props, describe(result.data))
    }

    res.setHeader('Cache-Control', 'private, no-store')
    return { props }
  }, '/redeem/[code]')

/** The page props a lookup answer sets. */
function describe(info: RedeemCodeInfo): Partial<RedeemPageProps> {
  if (info.owned === true) {
    const isLifetime = info.redeem_kind === 'lifetime'
    return {
      kind: isLifetime ? 'license' : 'trial',
      status: info.status,
      trialDays: info.trial_days ?? info.duration_days ?? DEFAULT_TRIAL_DAYS,
      priceUsd: DEFAULT_PRICE_USD,
      tier: isLifetime ? (info.tier as LicenseCodeTier) : 'standard',
      points: info.points,
      seats: 0,
      requiresCard: false,
      owned: {
        redeemKind: info.redeem_kind,
        tier: info.tier,
        viewerState: info.viewer_state,
        ownerName: info.owner_name ?? null,
        referrerCode: info.referrer_code ?? null,
        referrerLink: info.referrer_link ?? null,
        maxUses: info.max_uses,
        usedCount: info.used_count,
        remaining: info.remaining,
        expiresAt: info.expires_at ?? null,
        friendDiscountPercent:
          typeof info.friend_discount_percent === 'number' && info.friend_discount_percent > 0
            ? info.friend_discount_percent
            : 0,
        currentPlan: info.current_plan ?? null,
        hasPaidCloud: Boolean(info.has_paid_cloud),
        redeemedAt: info.redeemed_at ?? null,
        grantEndsAt: info.grant_ends_at ?? null,
      },
    }
  }
  return info.kind === 'license'
    ? {
        kind: 'license',
        status: info.status,
        tier: info.tier,
        points: info.points,
        seats: info.seats ?? 0,
        owned: null,
      }
    : {
        kind: 'trial',
        status: info.status,
        trialDays: info.trial_days,
        priceUsd: info.price_usd,
        points: info.points ?? 500_000,
        requiresCard: info.requires_card ?? true,
        owned: null,
      }
}

function tierDisplayName(tier: OwnedRedeemTier): string {
  if (tier === 'plus' || tier === 'pro' || tier === 'max') {
    return CLOUD_TIER_NAMES[tier]
  }
  return LICENSES[tier].name
}

/** Display name for `owned.currentPlan` (m4: never render raw lowercase `'pro'` or `'teams'`). */
function currentPlanDisplayName(plan: string | null | undefined): string {
  if (!plan) return ''
  switch (plan.toLowerCase()) {
    case 'starter':
      return 'Starter Cloud'
    case 'plus':
      return 'Plus Cloud'
    case 'pro':
      return 'Pro Cloud'
    case 'max':
      return 'Max Cloud'
    case 'standard':
      return LICENSES.standard.name
    case 'premium':
      return LICENSES.premium.name
    case 'teams':
      return LICENSES.teams.name
    default:
      return plan.charAt(0).toUpperCase() + plan.slice(1)
  }
}

/**
 * How long a Cloud Redeem code's grant lasts, as its page says it: null for the 30-day month, which
 * keeps the "1 month" lines; else "1 year" or "N days".
 */
function cloudPeriod(
  t: (source: string, values?: Record<string, string | number>) => string,
  locale: string,
  days: number
): string | null {
  if (days === DEFAULT_TRIAL_DAYS) return null
  if (days === 365 || days === 366) return t('1 year')
  return t(
    countKey(locale, days, {
      one: '{p0} day',
      few: '{p0} days (2–4)',
      other: '{p0} days',
    }),
    { p0: days }
  )
}

function formatShortDate(value: string | null | undefined, locale: string): string {
  if (!value) return ''
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value))
}

function Notice({
  tone,
  title,
  children,
}: {
  tone: 'info' | 'error'
  title: string
  children: React.ReactNode
}) {
  const { t } = useI18n()

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="mt-8 flex max-w-xl items-start gap-3 rounded-lg border border-hairline bg-surface-card p-4"
    >
      <AlertCircle
        className={
          tone === 'error'
            ? 'mt-0.5 h-5 w-5 flex-none text-signal-yellow'
            : 'mt-0.5 h-5 w-5 flex-none text-content-muted'
        }
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-content">{t(title)}</p>
        <p className="mt-1 text-sm leading-6 text-content-muted">{children}</p>
      </div>
    </div>
  )
}

function UnavailableCode({
  code,
  kind,
  status,
}: {
  code: string
  kind: CodeKind
  status: TrialCodeStatus
}) {
  const { t } = useI18n()

  const copy = unavailableCopy(status, kind)
  return (
    <>
      <p className={metaLabel}>
        {status === 'not_found'
          ? t('Code')
          : kind === 'license'
          ? t('License code')
          : t('Trial code')}
      </p>
      <h1 className="mt-4 max-w-2xl text-4xl font-semibold leading-tight sm:text-5xl sm:leading-[1.1]">
        {t(copy.title)}
      </h1>
      <p className="mt-5 max-w-xl text-base leading-7 text-content-body">
        {code && (
          <>
            <span dir="ltr" className="font-mono text-content">{code}</span>
            {' · '}
          </>
        )}
        {t(copy.body)}
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link href="/redeem" className={primaryButton}>
          {t('Enter another code')}
        </Link>
        {kind === 'license' ? (
          <Link href="/ltd" className={secondaryButton}>
            {t('See licenses')}
          </Link>
        ) : (
          <Link href="/cloud-pricing" className={secondaryButton}>
            {t('See Cloud plans')}
          </Link>
        )}
      </div>
    </>
  )
}

function LicenseRedeemed({
  tier,
  points,
  seats,
  email,
}: {
  tier: LicenseCodeTier
  points: number
  seats: number
  email: string | null
}) {
  const { t, locale } = useI18n()

  const license = LICENSES[tier]
  const account = email ? <span className="text-content">{email}</span> : t('your account')
  return (
    <>
      <div className="flex items-center gap-3">
        <BadgeCheck className="h-5 w-5 text-content" aria-hidden="true" />
        <span className={metaLabel}>{t('License redeemed')}</span>
      </div>
      <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-tight sm:text-5xl sm:leading-[1.1]">
        <I18nText
          source={'Enconvo {p0} is yours'}
          values={{ p0: t(license.name) }}
        />
      </h1>
      <p className="mt-5 max-w-xl text-lg leading-8 text-content-body">
        {tier === 'teams' ? (
          <I18nText
            source={
              '{p1} is now the Team admin of {p0} lifetime Seats and holds the first one, and {p2} Cloud points were added to its balance to share with your team. Open Enconvo on your computer, sign in with this account, and assign the other Seats under Settings → Account → Teams.'
            }
            values={{ p0: seats.toLocaleString(locale), p1: account, p2: points.toLocaleString(locale) }}
          />
        ) : (
          <I18nText
            source={
              'Your lifetime {p0} license is on {p1}, and {p2} Cloud points were added to your balance. Open Enconvo on your computer and sign in with this account to start using it.'
            }
            values={{
              p0: t(license.name),
              p1: account,
              p2: points.toLocaleString(locale),
            }}
          />
        )}
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link href="/download" className={primaryButton}>
          {t('Download Enconvo')}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link href="/account" className={secondaryButton}>
          {t('Go to your account')}
        </Link>
      </div>
    </>
  )
}

/** Paper-and-ink GiftRedeem card for owned multi-use Redeem codes (Referral 2.0). */
function OwnedRedeemView({
  code,
  owned,
  trialDays,
  points,
  email,
  sessionChecked,
  opening,
  granted,
  endsAt,
  error,
  returnUrl,
  onRedeem,
  onSwitchAccount,
}: {
  code: string
  owned: OwnedMeta
  trialDays: number
  points: number
  email: string | null
  sessionChecked: boolean
  opening: boolean
  granted: boolean
  endsAt: string | null
  error: string | null
  returnUrl: string
  onRedeem: () => void
  onSwitchAccount: () => void
}) {
  const { t, locale } = useI18n()
  const [copied, setCopied] = useState(false)

  const tierName = tierDisplayName(owned.tier)
  const isCloud = owned.redeemKind === 'cloud'
  const licenseInfo = !isCloud ? LICENSES[owned.tier as LicenseCodeTier] : null
  const shareUrl = `${SITE_URL}/redeem/${encodeURIComponent(code)}`
  const expiryText = owned.expiresAt ? formatShortDate(owned.expiresAt, locale) : null
  const activeUntilText = formatShortDate(endsAt ?? owned.grantEndsAt, locale)
  const period = isCloud ? cloudPeriod(t, locale, trialDays) : null
  const monthlyPoints = isCloud && trialDays > MONTHLY_POINTS_MIN_DAYS

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  const headline = isCloud
    ? period
      ? owned.ownerName
        ? t('{p0} sent you {p1} of Enconvo {p2}', {
            p0: owned.ownerName,
            p1: period,
            p2: tierName,
          })
        : t('{p0} of Enconvo {p1} Cloud', { p0: period, p1: tierName })
      : owned.ownerName
      ? t('{p0} sent you 1 month of Enconvo {p1}', {
          p0: owned.ownerName,
          p1: tierName,
        })
      : t('1 month of Enconvo {p0} Cloud', { p0: tierName })
    : owned.ownerName
    ? t('{p0} sent you a lifetime Enconvo {p1} license', {
        p0: owned.ownerName,
        p1: tierName,
      })
    : t('Lifetime Enconvo {p0} license', { p0: tierName })

  return (
    <div className="min-h-screen bg-[#F4F3EF] text-[#1C1B19]">
      <SiteNav />
      <div className="mx-auto flex max-w-[1040px] flex-col gap-16 px-6 pb-20 pt-32 sm:pt-36">
        <main className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-5 rounded-[20px] border border-[#E2DED5] bg-white px-6 py-10 text-center sm:px-10 sm:py-12">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#E2DED5]">
            <Gift className="h-6 w-6 text-[#1C1B19]" aria-hidden="true" />
          </div>

          <div className="font-mono text-xs uppercase tracking-[0.08em] text-[#77736B]">
            {owned.ownerName ? (
              <I18nText
                source={'Redeem code from {p0}'}
                values={{ p0: <span dir="auto">{owned.ownerName}</span> }}
              />
            ) : (
              t('Redeem code')
            )}
          </div>

          <h1 className="font-serif text-3xl font-semibold leading-tight sm:text-[40px] sm:leading-[50px]">
            {granted
              ? isCloud
                ? period
                  ? t('Your {p0} of {p1} Cloud is ready', { p0: period, p1: tierName })
                  : t('Your month of {p0} Cloud is ready', { p0: tierName })
                : t('Enconvo {p0} is yours', { p0: tierName })
              : headline}
          </h1>

          <div className="inline-flex h-10 items-center gap-2.5 rounded-[10px] border border-dashed border-[#C9C4B8] bg-[#FAF9F6] px-4">
            <span className="text-[13px] text-[#77736B]">{t('Code')}</span>
            <span
              dir="ltr"
              className="font-mono text-base font-semibold tracking-[0.08em] tabular-nums"
            >
              {code}
            </span>
          </div>

          {granted ? (
            <div className="flex w-full max-w-[460px] flex-col items-center gap-5">
              <div
                role="status"
                className="w-full rounded-[14px] border border-[#E2DED5] bg-[#FAF9F6] px-4 py-3.5 text-start text-[15px] leading-6 text-[#3D3A35]"
              >
                {isCloud
                  ? t(
                      monthlyPoints
                        ? '{p0} AI points a month and {p1} Cloud features are active on your account until {p2}. No card, no renewal, no charge.'
                        : '{p0} AI points and {p1} Cloud features are active on your account until {p2}. No card, no renewal, no charge.',
                      {
                        p0: points.toLocaleString(locale),
                        p1: tierName,
                        p2: activeUntilText,
                      }
                    )
                  : t(
                      'Your lifetime {p0} license and {p1} Cloud points have been added to your account. Open Enconvo and sign in to start using it.',
                      {
                        p0: tierName,
                        p1: points.toLocaleString(locale),
                      }
                    )}
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/download" className={paperPrimary}>
                  {t('Download Enconvo')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link href="/account" className={paperSecondary}>
                  {t('Go to your account')}
                </Link>
              </div>
            </div>
          ) : owned.viewerState === 'used_up' ? (
            <div className="flex w-full max-w-[460px] flex-col items-center gap-5">
              <div
                role="status"
                className="w-full rounded-[14px] border border-[#E2DED5] px-4 py-3.5 text-start text-[15px] leading-6 text-[#3D3A35]"
              >
                {t('All uses of this code have been claimed ({p0} of {p1}).', {
                  p0: owned.usedCount,
                  p1: owned.maxUses,
                })}
              </div>
              {owned.friendDiscountPercent > 0 && owned.referrerCode && (
                <p className="text-[15px] leading-6 text-[#3D3A35]">
                  {owned.ownerName
                    ? t(
                        'You can still create an Enconvo account for {p0}% off your first purchase within 90 days, or ask {p1} for a new code.',
                        { p0: owned.friendDiscountPercent, p1: owned.ownerName }
                      )
                    : t(
                        'You can still create an Enconvo account for {p0}% off your first purchase within 90 days.',
                        { p0: owned.friendDiscountPercent }
                      )}
                </p>
              )}
              <div className="flex flex-wrap justify-center gap-3">
                {owned.referrerCode && owned.friendDiscountPercent > 0 ? (
                  <Link
                    href={`/i/${encodeURIComponent(owned.referrerCode)}`}
                    className={paperPrimary}
                  >
                    {email
                      ? t('Claim {p0}% friend discount', {
                          p0: owned.friendDiscountPercent,
                        })
                      : t('Create account, claim {p0}% off', {
                          p0: owned.friendDiscountPercent,
                        })}
                  </Link>
                ) : email ? (
                  <Link href="/#pricing" className={paperPrimary}>
                    {t('See plans')}
                  </Link>
                ) : (
                  <Link href="/register" className={paperPrimary}>
                    {t('Create your account')}
                  </Link>
                )}
              </div>
            </div>
          ) : owned.viewerState === 'has_plan' ? (
            <div className="flex w-full max-w-[460px] flex-col items-center gap-5">
              <div
                role="status"
                className="w-full rounded-[14px] border border-[#E2DED5] px-4 py-3.5 text-start text-[15px] leading-6 text-[#3D3A35]"
              >
                {isCloud && owned.hasPaidCloud
                  ? t(
                      'Your account has an active paid Cloud subscription, so a free Cloud month cannot be applied — no use was spent. Share the link with a friend who is new to Enconvo.'
                    )
                  : owned.currentPlan
                  ? t(
                      'Your account already has {p0}, so this {p1} code cannot be applied — no use was spent. Share the link with a friend who is new to Enconvo.',
                      {
                        p0: currentPlanDisplayName(owned.currentPlan),
                        p1: tierName,
                      }
                    )
                  : t(
                      'Your account already has this plan or a higher one, so no use was spent. Share the link with a friend who is new to Enconvo.'
                    )}
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className={paperPrimary}
                >
                  {copied ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copied ? t('Copied') : t('Copy redeem link')}
                </button>
                <button
                  type="button"
                  onClick={onSwitchAccount}
                  className={paperSecondary}
                >
                  {t('Use another account')}
                </button>
              </div>
            </div>
          ) : owned.viewerState === 'redeemed' ? (
            <div className="flex w-full max-w-[460px] flex-col items-center gap-5">
              <div
                role="status"
                className="w-full rounded-[14px] border border-[#E2DED5] px-4 py-3.5 text-start text-[15px] leading-6 text-[#3D3A35]"
              >
                {isCloud && activeUntilText
                  ? t(
                      period
                        ? 'You have already redeemed this code — your {p0} Cloud runs until {p1}. Each account can redeem a code once.'
                        : 'You have already redeemed this code — your {p0} month runs until {p1}. Each account can redeem a code once.',
                      { p0: tierName, p1: activeUntilText }
                    )
                  : t(
                      'You have already redeemed this code. Each account can redeem a code once.'
                    )}
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/account" className={paperPrimary}>
                  {t('Go to your account')}
                </Link>
                <Link href="/download" className={paperSecondary}>
                  {t('Download Enconvo')}
                </Link>
              </div>
            </div>
          ) : owned.viewerState === 'own' ? (
            <div className="flex w-full max-w-[460px] flex-col items-center gap-5">
              <div
                role="status"
                className="w-full rounded-[14px] border border-[#E2DED5] px-4 py-3.5 text-start text-[15px] leading-6 text-[#3D3A35]"
              >
                {t(
                  "This is your own Redeem code — it's for sharing with friends and can't be redeemed on your own account. Send the link to a friend who hasn't tried Enconvo yet."
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className={paperPrimary}
                >
                  {copied ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copied ? t('Copied') : t('Copy redeem link')}
                </button>
              </div>
            </div>
          ) : owned.viewerState === 'expired' ? (
            <div className="flex w-full max-w-[460px] flex-col items-center gap-5">
              <div
                role="status"
                className="w-full rounded-[14px] border border-[#E2DED5] px-4 py-3.5 text-start text-[15px] leading-6 text-[#3D3A35]"
              >
                {expiryText
                  ? t('This Redeem code expired on {p0}.', { p0: expiryText })
                  : t('This code has expired')}
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/redeem" className={paperPrimary}>
                  {t('Enter another code')}
                </Link>
                <Link href="/#pricing" className={paperSecondary}>
                  {t('See plans')}
                </Link>
              </div>
            </div>
          ) : owned.viewerState === 'disabled' ? (
            <div className="flex w-full max-w-[460px] flex-col items-center gap-5">
              <div
                role="status"
                className="w-full rounded-[14px] border border-[#E2DED5] px-4 py-3.5 text-start text-[15px] leading-6 text-[#3D3A35]"
              >
                {t(
                  'This Redeem code is no longer active. Grants already claimed stay active.'
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/redeem" className={paperPrimary}>
                  {t('Enter another code')}
                </Link>
                <Link href="/#pricing" className={paperSecondary}>
                  {t('See plans')}
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex w-full flex-col items-center gap-5">
              <ul className="flex w-full max-w-[420px] flex-col gap-2.5 text-start text-[15px] leading-6 text-[#3D3A35]">
                {isCloud ? (
                  <>
                    <li className="flex gap-2.5">
                      <Check
                        className="mt-1 h-[18px] w-[18px] flex-none text-[#1C1B19]"
                        aria-hidden="true"
                      />
                      <span>
                        {monthlyPoints
                          ? t(
                              '{p0} of {p1} Cloud with {p2} AI points every month — no API keys needed',
                              {
                                p0: period ?? '',
                                p1: tierName,
                                p2: points.toLocaleString(locale),
                              }
                            )
                          : t(
                              '{p0} days of {p1} Cloud with {p2} AI points — no API keys needed',
                              {
                                p0: trialDays,
                                p1: tierName,
                                p2: points.toLocaleString(locale),
                              }
                            )}
                      </span>
                    </li>
                    <li className="flex gap-2.5">
                      <Check
                        className="mt-1 h-[18px] w-[18px] flex-none text-[#1C1B19]"
                        aria-hidden="true"
                      />
                      <span>
                        {t(
                          'No card required — ends automatically with no renewal or charge'
                        )}
                      </span>
                    </li>
                  </>
                ) : (
                  <>
                    <li className="flex gap-2.5">
                      <Check
                        className="mt-1 h-[18px] w-[18px] flex-none text-[#1C1B19]"
                        aria-hidden="true"
                      />
                      <span>
                        {t(
                          'Lifetime {p0} license ({p1}, {p2}) with {p3} one-time Cloud points',
                          {
                            p0: tierName,
                            p1: t(licenseInfo?.devices ?? '2 devices'),
                            p2: t(licenseInfo?.updates ?? '1 year of free updates'),
                            p3: points.toLocaleString(locale),
                          }
                        )}
                      </span>
                    </li>
                    <li className="flex gap-2.5">
                      <Check
                        className="mt-1 h-[18px] w-[18px] flex-none text-[#1C1B19]"
                        aria-hidden="true"
                      />
                      <span>{t('Nothing to pay and no card required')}</span>
                    </li>
                  </>
                )}
                {owned.friendDiscountPercent > 0 && (
                  <li className="flex gap-2.5">
                    <Check
                      className="mt-1 h-[18px] w-[18px] flex-none text-[#1C1B19]"
                      aria-hidden="true"
                    />
                    <span>
                      {t(
                        'If you buy later, you still get {p0}% off your first purchase within 90 days',
                        { p0: owned.friendDiscountPercent }
                      )}
                    </span>
                  </li>
                )}
              </ul>

              {error && (
                <div
                  role="alert"
                  className="w-full max-w-[460px] rounded-[14px] border border-[#E2DED5] bg-[#FAF9F6] px-4 py-3 text-start text-sm text-[#1C1B19]"
                >
                  {t(error)}
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-3">
                {email ? (
                  <button
                    type="button"
                    onClick={onRedeem}
                    disabled={opening}
                    className={paperPrimary}
                  >
                    {opening ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        {t('Redeeming…')}
                      </>
                    ) : (
                      <>
                        {t('Redeem now')}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                ) : (
                  <>
                    <Link
                      href={`/login?returnUrl=${returnUrl}`}
                      className={paperPrimary}
                    >
                      {t('Sign in to redeem')}
                    </Link>
                    <Link
                      href={`/register?returnUrl=${returnUrl}`}
                      className={paperSecondary}
                    >
                      {t('Create your account')}
                    </Link>
                  </>
                )}
              </div>

              <p className="text-[13px] leading-5 text-[#77736B] tabular-nums">
                {expiryText
                  ? t(
                      '{p0} of {p1} uses left · One per account · Valid until {p2}',
                      {
                        p0: owned.remaining,
                        p1: owned.maxUses,
                        p2: expiryText,
                      }
                    )
                  : t('{p0} of {p1} uses left · One per account', {
                      p0: owned.remaining,
                      p1: owned.maxUses,
                    })}
              </p>

              {sessionChecked && email && (
                <p className="text-[13px] text-[#77736B]">
                  {t('Redeeming as ')}{' '}
                  <span dir="ltr" className="text-[#1C1B19]">
                    {email}
                  </span>
                  .{' '}
                  <button
                    type="button"
                    onClick={onSwitchAccount}
                    className="text-[#1C1B19] underline decoration-[#C9C4B8] underline-offset-4"
                  >
                    {t('Use another account')}
                  </button>
                </p>
              )}
            </div>
          )}
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2DED5] pt-5 text-[13px] leading-5 text-[#77736B]">
          <span>
            {t(
              'Redeem codes are issued by Enconvo to referrers to share with friends. Redeeming agrees to Enconvo terms.'
            )}
          </span>
          <Link
            href="/affiliate/terms"
            className="text-[#1C1B19] underline decoration-[#C9C4B8] underline-offset-4 hover:text-[#3D3A35]"
          >
            {t('Referral rules')}
          </Link>
        </footer>
      </div>
      <Footer />
    </div>
  )
}

export default function RedeemCodePage(props: RedeemPageProps) {
  const { t, locale } = useI18n()

  const { code, status: initialStatus } = props
  const router = useRouter()
  // A lookup the server couldn't make is made again here, and may change the kind or viewer state.
  const [info, setInfo] = useState(props)
  const { kind, trialDays, priceUsd, tier, points, seats, requiresCard, owned } = info
  const [status, setStatus] = useState<PageStatus>(initialStatus)
  const [granted, setGranted] = useState(false)
  const [endsAt, setEndsAt] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canceled = router.query.canceled === 'true'
  const returnUrl = encodeURIComponent(`/redeem/${code}`)

  useEffect(() => {
    if (status === 'available' && kind === 'trial' && !owned) {
      trackEvent('trial_code_viewed', { requires_card: requiresCard, days: trialDays }, { includePagePath: false })
    }
  }, [status, kind, requiresCard, trialDays, owned])

  // Refresh code info on client if SSR timed out OR whenever auth state changes (for owned viewer_state).
  useEffect(() => {
    let cancelled = false
    const refresh = async (accessToken?: string) => {
      const normalized = normalizeTrialCode(code)
      if (!normalized) return
      const result = await fetchRedeemCode(normalized, undefined, accessToken)
      if (cancelled || !result.ok) return
      setInfo((current) => ({ ...current, ...describe(result.data) }))
      setStatus(result.data.status)
    }
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setEmail(data.session?.user.email ?? null)
      setSessionChecked(true)
      if (initialStatus === 'unknown' || data.session?.access_token) {
        void refresh(data.session?.access_token)
      }
    })
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setEmail(session?.user.email ?? null)
        void refresh(session?.access_token)
      }
    )
    return () => {
      cancelled = true
      listener.subscription.unsubscribe()
    }
  }, [code, initialStatus])

  async function redeem() {
    setError(null)
    setOpening(true)
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      setEmail(null)
      setOpening(false)
      return
    }
    const result = await redeemCode(
      data.session.access_token,
      normalizeTrialCode(code)
    )
    if (result.ok) {
      const answer = result.data
      if (answer.kind === 'license') {
        setInfo((current) => ({
          ...current,
          kind: 'license',
          tier: answer.tier,
          points: answer.points,
          seats: answer.seats ?? 0,
        }))
        setOpening(false)
        setGranted(true)
        return
      }
      if (answer.kind === 'trial') {
        setInfo((current) => ({
          ...current,
          kind: 'trial',
          requiresCard: false,
          points: answer.points,
          trialDays: answer.trial_days,
        }))
        setEndsAt(answer.ends_at)
        setOpening(false)
        setGranted(true)
        if (!owned) {
          trackEvent('trial_code_redeemed', { requires_card: false, days: answer.trial_days, points: answer.points }, { includePagePath: false })
        }
        return
      }
      // Keep the button busy while the browser leaves for Stripe.
      window.location.assign(answer.url)
      return
    }
    setOpening(false)
    if (owned) {
      const nextViewer = OWNED_VIEWER_BY_REASON[result.reason]
      if (nextViewer) {
        setInfo((current) =>
          current.owned
            ? {
                ...current,
                owned: {
                  ...current.owned,
                  viewerState: nextViewer,
                  hasPaidCloud:
                    current.owned.hasPaidCloud ||
                    result.reason === 'already_subscribed',
                },
              }
            : current
        )
        return
      }
    }
    const unavailable = STATUS_BY_REASON[result.reason]
    if (unavailable) setStatus(unavailable)
    else setError(result.message)
  }

  if (owned) {
    const ownedPeriod =
      owned.redeemKind === 'cloud' ? cloudPeriod(t, locale, trialDays) : null
    const ownedTitle =
      owned.redeemKind === 'cloud'
        ? ownedPeriod
          ? t('Redeem {p0} of Enconvo {p1} Cloud', {
              p0: ownedPeriod,
              p1: tierDisplayName(owned.tier),
            })
          : t('Redeem 1 month of Enconvo {p0} Cloud', {
              p0: tierDisplayName(owned.tier),
            })
        : t('Redeem your Enconvo {p0} license', {
            p0: tierDisplayName(owned.tier),
          })
    return (
      <>
        <Head>
          <title>{ownedTitle}</title>
          <meta
            name="description"
            content={t('Redeem an Enconvo code shared by a friend.')}
          />
        </Head>
        <OwnedRedeemView
          code={code}
          owned={owned}
          trialDays={trialDays}
          points={points}
          email={email}
          sessionChecked={sessionChecked}
          opening={opening}
          granted={granted}
          endsAt={endsAt}
          error={error}
          returnUrl={returnUrl}
          onRedeem={() => void redeem()}
          onSwitchAccount={() => void supabase.auth.signOut({ scope: 'local' })}
        />
      </>
    )
  }

  const trialPeriod = t(
    countKey(locale, trialDays, {
      one: '{p0} day',
      few: '{p0} days (2–4)',
      other: '{p0} days',
    }),
    { p0: trialDays }
  )
  const price = `$${priceUsd}/month`
  const license = LICENSES[tier]
  const isLicense = kind === 'license'
  const isTeams = isLicense && tier === 'teams'

  return (
    <>
      <Head>
        <title>
          {isLicense
            ? t('Redeem your Enconvo {p0} license', { p0: license.name })
            : t('Redeem a free month of Enconvo Cloud')}
        </title>
        <meta
          name="description"
          content={t(
            isLicense
              ? `Redeem your license code for a lifetime Enconvo ${license.name} license.`
              : 'Redeem your trial code for a free month of the Enconvo Plus Cloud plan.'
          )}
        />
      </Head>
      <div className="min-h-screen bg-canvas text-content">
        <SiteNav />
        <main className="mx-auto max-w-[1240px] px-6 pb-24 pt-36 lg:px-12">
          {granted ? (
            isLicense ? <LicenseRedeemed tier={tier} points={points} seats={seats} email={email} /> : (
              <div>
                <span className={metaLabel}>{t('Trial activated')}</span>
                <h1 className="mt-6 text-4xl font-semibold">{t('Your free month of Plus Cloud is ready')}</h1>
                <p className="mt-5 max-w-xl text-lg leading-8 text-content-body">
                  {t('{points} AI points and Plus Cloud features are on your account until {date}. No card, no renewal, no charge. Unused trial points expire then; your top-ups and lifetime license stay.', { points: points.toLocaleString(locale), date: endsAt ? new Date(endsAt).toLocaleString(locale) : '' })}
                </p>
                <div className="mt-8 flex gap-3">
                  <Link href="/download" className={primaryButton}>{t('Download Enconvo')}</Link>
                  <Link href="/account" className={secondaryButton}>{t('Go to your account')}</Link>
                </div>
              </div>
            )
          ) : status !== 'available' && status !== 'unknown' ? (
            <UnavailableCode code={code} kind={kind} status={status} />
          ) : (
            <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-start lg:gap-16">
              <div>
                <div className="flex items-center gap-3">
                  <span className={metaLabel}>
                    {isLicense ? t('License code') : t('Trial code')}
                  </span>
                  <span dir="ltr" className="rounded-md border border-hairline bg-surface-card px-2 py-1 font-mono text-sm tracking-[0.12em] text-content">
                    {code}
                  </span>
                </div>
                <h1 className="mt-6 max-w-xl text-4xl font-semibold leading-tight sm:text-5xl sm:leading-[1.1]">
                  {isLicense
                    ? t('Enconvo {p0}, yours for life', { p0: license.name })
                    : t('A free month of Enconvo Cloud')}
                </h1>
                {isTeams ? (
                  <p className="mt-5 max-w-xl text-lg leading-8 text-content-body">
                    <I18nText
                      source={
                        'This code makes your Enconvo account the Team admin of {p0} lifetime Seats, each one a device with Premium features, with {p1} Cloud points to share with your team.'
                      }
                      values={{
                        p0: <span className="font-semibold text-content">{seats.toLocaleString(locale)}</span>,
                        p1: points.toLocaleString(locale),
                      }}
                    />
                  </p>
                ) : isLicense ? (
                  <p className="mt-5 max-w-xl text-lg leading-8 text-content-body">
                    <I18nText
                      source={
                        'This code puts a lifetime {p0} on your Enconvo account, with {p1} Cloud points for AI chat, images, video, speech and search.'
                      }
                      values={{
                        p0: (
                          <span className="font-semibold text-content">
                            {t(license.name)} {t(' license')}
                          </span>
                        ),
                        p1: points.toLocaleString(locale),
                      }}
                    />
                  </p>
                ) : !requiresCard ? (
                  <p className="mt-5 max-w-xl text-lg leading-8 text-content-body">
                    {t('Try Plus Cloud features with {points} AI points for {days} days. No credit card required. The trial ends automatically, with no renewal or charge.', { points: points.toLocaleString(locale), days: trialDays })}
                  </p>
                ) : (
                  <p className="mt-5 max-w-xl text-lg leading-8 text-content-body">
                    <I18nText
                      source={
                        'This code starts the {p0} with the first {p1} free: Cloud points every month for AI chat, images, video, speech and search in Enconvo.'
                      }
                      values={{
                        p0: (
                          <span className="font-semibold text-content">
                            {t('Plus Cloud plan')}
                          </span>
                        ),
                        p1: trialPeriod,
                      }}
                    />
                  </p>
                )}

                {canceled && !error && !isLicense && (
                  <Notice tone="info" title={t('Checkout was cancelled')}>
                    {t(
                      "Your code hasn't been used. Start again whenever you're ready."
                    )}
                  </Notice>
                )}
                {error && (
                  <Notice
                    tone="error"
                    title={
                      isLicense
                        ? t("Couldn't redeem your license")
                        : t("Couldn't start your free month")
                    }
                  >
                    {t(error)}
                  </Notice>
                )}

                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  {email ? (
                    <button
                      type="button"
                      onClick={() => void redeem()}
                      disabled={opening}
                      className={primaryButton}
                    >
                      {opening ? (
                        <>
                          <Loader2
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          {isLicense || !requiresCard ? t('Redeeming…') : t('Opening checkout…')}
                        </>
                      ) : (
                        <>
                          {isLicense
                            ? t('Redeem your license')
                            : t('Start your free month')}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  ) : (
                    <>
                      <Link
                        href={`/register?returnUrl=${returnUrl}`}
                        className={primaryButton}
                      >
                        {t('Create your account')}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                      <Link
                        href={`/login?returnUrl=${returnUrl}`}
                        className={secondaryButton}
                      >
                        {t('Sign in')}
                      </Link>
                    </>
                  )}
                </div>
                {sessionChecked && (
                  <p className="mt-4 text-sm text-content-muted">
                    {email ? (
                      <>
                        {t('Redeeming as ')}
                        <span className="text-content">{email}</span>.{' '}
                        <button
                          type="button"
                          onClick={() =>
                            void supabase.auth.signOut({ scope: 'local' })
                          }
                          className="text-content underline decoration-hairline-strong underline-offset-4"
                        >
                          {t('Use another account')}
                        </button>
                      </>
                    ) : (
                      t(
                        'Sign in to the account you use in the Enconvo app. The {p0} is added to that account.',
                        { p0: isLicense ? 'license' : 'plan' }
                      )
                    )}
                  </p>
                )}
              </div>

              {isLicense ? (
                <div className="rounded-[10px] border border-hairline-strong bg-surface-elevated p-6">
                  <h2 className={metaLabel}>{t('What you get')}</h2>
                  <dl className="mt-5 divide-y divide-hairline text-sm">
                    <div className="flex items-baseline justify-between gap-4 pb-4">
                      <dt className="text-content-muted">{t('License')}</dt>
                      <dd className="font-semibold text-content">
                        {t(license.name)}
                        {t(', lifetime')}
                      </dd>
                    </div>
                    {isTeams && (
                      <div className="flex items-baseline justify-between gap-4 py-4">
                        <dt className="text-content-muted">{t('Seats')}</dt>
                        <dd className="text-content">{seats.toLocaleString(locale)}</dd>
                      </div>
                    )}
                    <div className="flex items-baseline justify-between gap-4 py-4">
                      <dt className="text-content-muted">{t('Devices')}</dt>
                      <dd className="text-content">{t(license.devices)}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4 py-4">
                      <dt className="text-content-muted">{t('Updates')}</dt>
                      <dd className="text-content">{t(license.updates)}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4 py-4">
                      <dt className="text-content-muted">
                        {t('Cloud points')}
                      </dt>
                      <dd className="text-content">
                        {points.toLocaleString(locale)}
                        {t(', one time')}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4 pt-4">
                      <dt className="text-content-muted">{t('Price')}</dt>
                      <dd className="font-semibold text-content">$0</dd>
                    </div>
                  </dl>
                  <p className="mt-6 text-xs leading-5 text-content-ash">
                    {isTeams
                      ? t(
                          "Nothing to pay and no card needed. The account you're signed in with becomes the Team admin, holds the first Seat and assigns the others by email in the Enconvo app. Accounts that already manage a team or hold a Seat on one can't redeem it."
                        )
                      : t(
                          "Nothing to pay and no card needed. The license goes on the account you're signed in with and can't be moved afterwards. Accounts that already have this license or a higher one can't redeem it."
                        )}
                  </p>
                </div>
              ) : (
                <div className="rounded-[10px] border border-hairline-strong bg-surface-elevated p-6">
                  <h2 className={metaLabel}>{t('How it works')}</h2>
                  <dl className="mt-5 divide-y divide-hairline text-sm">
                    <div className="flex items-baseline justify-between gap-4 pb-4">
                      <dt className="text-content-muted">{t('Today')}</dt>
                      <dd className="font-semibold text-content">$0</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4 py-4">
                      <dt className="text-content-muted">
                        {t('First ')}
                        {trialPeriod}
                      </dt>
                      <dd className="text-content">
                        {t('Plus Cloud plan, free')}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4 pt-4">
                      <dt className="text-content-muted">{t('After that')}</dt>
                      <dd className="text-content">
                        {!requiresCard ? t('Ends automatically. No charge.') : <I18nText
                          source={'{p0}, cancel any time'}
                          values={{ p0: price }}
                        />}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-6 text-xs leading-5 text-content-ash">
                    {!requiresCard ? t('No card required. Includes {points} AI points for {days} days from redemption. Unused trial points expire at the end; top-ups and lifetime licenses stay. One trial code per account; accounts with an active Cloud plan cannot redeem one.', { points: points.toLocaleString(locale), days: trialDays }) : <I18nText
                      source="Stripe asks for a payment method but charges nothing today. The plan renews at {price} when the free {period} end, unless you cancel before then from your {account}. One trial code per account; accounts that already have a Cloud plan can't redeem one."
                      values={{
                        price,
                        period: trialPeriod,
                        account: (
                          <Link
                            href="/account"
                            className="text-content-muted underline decoration-hairline-strong underline-offset-4"
                          >
                            {t('account')}
                          </Link>
                        ),
                      }}
                    />}
                  </p>
                </div>
              )}
            </div>
          )}
        </main>
        <Footer />
      </div>
    </>
  )
}

import { I18nText } from '@/i18n/I18nText'
import { countKey } from '@/i18n/locale'
import { withI18nProps } from '@/i18n/server'
import { useI18n } from '@/i18n/I18nProvider'
import { useEffect, useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import type { GetServerSideProps } from 'next'
import { AlertCircle, ArrowRight, BadgeCheck, Loader2 } from 'lucide-react'
import { Footer } from '@/components/Footer'
import {
  metaLabel,
  primaryButton,
  secondaryButton,
} from '@/components/landing-styles'
import { SiteNav } from '@/components/SiteNav'
import { supabase } from '@/lib/supabase'
import { trackEvent } from '@/lib/analytics'
import {
  fetchRedeemCode,
  LICENSES,
  redeemCode,
  type LicenseCodeTier,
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
}

const LOOKUP_TIMEOUT_MS = 3500
const DEFAULT_TRIAL_DAYS = 30
const DEFAULT_PRICE_USD = 10
const DEFAULT_LICENSE_POINTS = 50_000

/** Refusals that mean the code itself can't be redeemed any more. */
const STATUS_BY_REASON: Record<string, TrialCodeStatus> = {
  code_used: 'used',
  code_disabled: 'disabled',
  code_expired: 'expired',
  not_found: 'not_found',
}

export const getServerSideProps: GetServerSideProps<RedeemPageProps> =
  withI18nProps(async ({ params, res }) => {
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
    }

    if (code) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS)
      const result = await fetchRedeemCode(code, controller.signal)
      clearTimeout(timer)
      if (result.ok) Object.assign(props, describe(result.data))
    }

    res.setHeader('Cache-Control', 'private, no-store')
    return { props }
  }, '/redeem/[code]')

/** The page props a lookup answer sets. */
function describe(info: RedeemCodeInfo): Partial<RedeemPageProps> {
  return info.kind === 'license'
    ? {
        kind: 'license',
        status: info.status,
        tier: info.tier,
        points: info.points,
        seats: info.seats ?? 0,
      }
    : {
        kind: 'trial',
        status: info.status,
        trialDays: info.trial_days,
        priceUsd: info.price_usd,
        points: info.points ?? 500_000,
        requiresCard: info.requires_card ?? true,
      }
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
  const { t, locale } = useI18n()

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
  const { t, locale } = useI18n()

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
            <span className="font-mono text-content">{code}</span>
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

export default function RedeemCodePage(props: RedeemPageProps) {
  const { t, locale } = useI18n()

  const { code, status: initialStatus } = props
  const router = useRouter()
  // A lookup the server couldn't make is made again here, and may change the kind.
  const [info, setInfo] = useState(props)
  const { kind, trialDays, priceUsd, tier, points, seats, requiresCard } = info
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
    if (status === 'available' && kind === 'trial') {
      trackEvent('trial_code_viewed', { requires_card: requiresCard, days: trialDays }, { includePagePath: false })
    }
  }, [status, kind, requiresCard, trialDays])

  useEffect(() => {
    if (initialStatus !== 'unknown') return
    let cancelled = false
    void fetchRedeemCode(normalizeTrialCode(code)).then((result) => {
      if (cancelled || !result.ok) return
      setInfo((current) => ({ ...current, ...describe(result.data) }))
      setStatus(result.data.status)
    })
    return () => {
      cancelled = true
    }
  }, [code, initialStatus])

  useEffect(() => {
    let cancelled = false
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setEmail(data.session?.user.email ?? null)
      setSessionChecked(true)
    })
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setEmail(session?.user.email ?? null)
      }
    )
    return () => {
      cancelled = true
      listener.subscription.unsubscribe()
    }
  }, [])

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
        setInfo((current) => ({ ...current, kind: 'trial', requiresCard: false, points: answer.points, trialDays: answer.trial_days }))
        setEndsAt(answer.ends_at)
        setOpening(false)
        setGranted(true)
        trackEvent('trial_code_redeemed', { requires_card: false, days: answer.trial_days, points: answer.points }, { includePagePath: false })
        return
      }
      // Keep the button busy while the browser leaves for Stripe.
      window.location.assign(answer.url)
      return
    }
    setOpening(false)
    const unavailable = STATUS_BY_REASON[result.reason]
    if (unavailable) setStatus(unavailable)
    else setError(result.message)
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
                  <span className="rounded-md border border-hairline bg-surface-card px-2 py-1 font-mono text-sm tracking-[0.12em] text-content">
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
                        'This code makes your Enconvo account the Team admin of {p0} lifetime Seats, each one a computer with Premium features, with {p1} Cloud points to share with your team.'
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
                      onClick={redeem}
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
                      <dt className="text-content-muted">{t('Computers')}</dt>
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

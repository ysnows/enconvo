import { I18nText } from '@/i18n/I18nText'
import { localizePath, openGraphLocales } from '@/i18n/locale'
import { withI18nProps } from '@/i18n/server'
import { useI18n } from '@/i18n/I18nProvider'
import { useEffect, useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import type { GetServerSideProps } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { ArrowRight, Check, Copy } from 'lucide-react'
import { Footer } from '@/components/Footer'
import { InviteRedeemMessage } from '@/components/InviteRedeemMessage'
import { SiteNav } from '@/components/SiteNav'
import { ByVisitorOs } from '@/components/ByVisitorOs'
import { LinuxLogoIcon, WindowsLogoIcon } from '@/components/PlatformIcons'
import { IPHONE_APP_TESTFLIGHT_URL } from '@/data/iphoneApp'
import { SITE_URL } from '@/data/siteMetadata'
import { affiliateCode } from '@/lib/affiliate-journey'
import { authCookieOptions, LEGACY_AUTH_COOKIE } from '@/lib/auth-cookie'
import { hasConsent, onCookieConsentChange } from '@/lib/cookie-consent'
import { trackEvent } from '@/lib/analytics'
import { desktopDownloadUrl, type BetaPlatform } from '@/lib/desktop-downloads'
import { lifetimePrices, usd } from '@/lib/lifetime-pricing'
import { SUBSCRIPTION_CENTS } from '@/lib/stripe-prices'
import { supabase } from '@/lib/supabase'
import { useInviteRedeemed } from '@/lib/invite-auto-redeem'
import {
  clearInviteCookie,
  fetchInviteCode,
  getLastRedeemOutcome,
  INVITER_TERMS,
  inviteCookieHeader,
  normalizeInviteCode,
  recordInviteClick,
  type InviteCodeInfo,
  type RedeemResult,
} from '@/lib/invite'

/** The Affiliate code to start a journey with, when the link belongs to an approved Affiliate/referrer. */
function affiliateLinkCode(info: InviteCodeInfo): string | null {
  return info.valid && info.tier === 'affiliate'
    ? affiliateCode(info.affiliate_code)
    : null
}

// "unknown" = the Worker could not be reached while rendering; the browser asks again.
type InviteStatus = 'valid' | 'invalid' | 'unknown'

interface InvitePageProps {
  code: string
  status: InviteStatus
  friendDiscountPercent: number
  windowDays: number
  referrerName: string | null
  affiliateVia: string | null
  isOwn: boolean
  alreadyPaid: boolean
  canUpgrade: boolean
  renderedAt: number
}

const LOOKUP_TIMEOUT_MS = 3500
const DOWNLOAD_ARM64 =
  'https://api.enconvo.com/app/download?arch=arm64&platform=darwin'
const DOWNLOAD_X64 =
  'https://api.enconvo.com/app/download?arch=x64&platform=darwin'
const OG_IMAGE = `${SITE_URL}/og/enconvo-speak-select-ask-v2.jpg`

const paperPrimary =
  'inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#1C1B19] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#33312D]'
const paperSecondary =
  'inline-flex h-12 items-center justify-center gap-2 rounded-[10px] border border-[#1C1B19] bg-transparent px-5 text-[15px] font-semibold text-[#1C1B19] transition-colors hover:bg-[#1C1B19]/[0.05]'

function hasAuthCookie(cookies: Partial<Record<string, string>> | undefined): boolean {
  if (!cookies) return false
  return Object.keys(cookies).some((name) =>
    name.replace(/^__Host-/, '').startsWith(LEGACY_AUTH_COOKIE)
  )
}

export const getServerSideProps: GetServerSideProps<InvitePageProps> =
  withI18nProps(async (ctx) => {
    const { params, res } = ctx
    const code = normalizeInviteCode(
      typeof params?.code === 'string' ? params.code : ''
    )
    let status: InviteStatus = code ? 'unknown' : 'invalid'
    // Codex #19: default to 0 until the Worker confirms a positive `friend_discount_percent`,
    // so rolling deploys against an older Worker (or discount=0 config) never promise 10% off.
    let friendDiscountPercent = 0
    let windowDays = 30
    let referrerName: string | null = null
    let affiliateVia: string | null = null
    let isOwn = false
    let alreadyPaid = false
    let canUpgrade = false

    let accessToken: string | undefined
    if (ctx.req && hasAuthCookie(ctx.req.cookies)) {
      try {
        const serverSupabase = createServerSupabaseClient(ctx, {
          cookieOptions: authCookieOptions,
        })
        const { data } = await serverSupabase.auth.getSession()
        accessToken = data.session?.access_token
      } catch {
        // Anonymous fallback when auth cookies cannot be read.
      }
    }

    if (code) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS)
      const result = await fetchInviteCode(code, controller.signal, accessToken)
      clearTimeout(timer)
      if (result.ok) {
        status = result.data.valid ? 'valid' : 'invalid'
        friendDiscountPercent =
          typeof result.data.friend_discount_percent === 'number' &&
          result.data.friend_discount_percent > 0
            ? result.data.friend_discount_percent
            : 0
        if (typeof result.data.window_days === 'number' && result.data.window_days > 0) {
          windowDays = result.data.window_days
        }
        referrerName = result.data.referrer_name ?? null
        affiliateVia = affiliateLinkCode(result.data)
        isOwn = Boolean(result.data.is_own)
        alreadyPaid = Boolean(result.data.already_paid)
        canUpgrade = Boolean(result.data.can_upgrade)
      }
    }

    const renderedAt = Date.now()
    // Keep a well-formed code even when the lookup failed: Redemption checks it again.
    if (status !== 'invalid')
      res.setHeader(
        'Set-Cookie',
        inviteCookieHeader(code, process.env.NODE_ENV === 'production', renderedAt)
      )
    res.setHeader('Cache-Control', 'private, no-store')

    return {
      props: {
        code,
        status,
        friendDiscountPercent,
        windowDays,
        referrerName,
        affiliateVia,
        isOwn,
        alreadyPaid,
        canUpgrade,
        renderedAt,
      },
    }
  }, '/i/[code]')

function AppleLogoIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  )
}

/** The visitor's own app: the Mac app, or the Windows or Linux Beta on those systems. */
function DownloadButton({ primary }: { primary: boolean }) {
  const { t, locale } = useI18n()
  const className = primary ? paperPrimary : paperSecondary
  const beta = (platform: BetaPlatform) => (
    <a
      href={desktopDownloadUrl(platform)}
      onClick={() =>
        trackEvent('download_click', {
          platform,
          channel: platform === 'windows' ? 'exe' : 'deb',
          placement: 'invite',
        })
      }
      className={className}
    >
      {platform === 'windows' ? (
        <WindowsLogoIcon className="h-4 w-4" />
      ) : (
        <LinuxLogoIcon className="h-4 w-4" />
      )}
      {platform === 'windows'
        ? t('Download for Windows')
        : t('Download for Linux')}
    </a>
  )

  return (
    <ByVisitorOs
      mac={
        <a
          href={localizePath(DOWNLOAD_ARM64, locale)}
          onClick={() =>
            trackEvent('download_click', { arch: 'arm64', placement: 'invite' })
          }
          className={className}
        >
          <AppleLogoIcon className="h-4 w-4" />
          {t('Download for Mac')}
        </a>
      }
      windows={beta('windows')}
      linux={beta('linux')}
    />
  )
}

const noteLink =
  'text-[#3D3A35] underline decoration-[#C9C4B8] underline-offset-4 hover:text-[#1C1B19]'

/** Under the download: the Intel build on a Mac, every download on Windows and Linux. */
function DownloadNote() {
  const { t, locale } = useI18n()
  const allDownloads = (
    <p className="mt-3 text-xs leading-5 text-[#77736B]">
      <I18nText
        source={'Free to start · {p0}'}
        values={{
          p0: (
            <Link href="/download" className={noteLink}>
              {t('All downloads')}
            </Link>
          ),
        }}
      />
    </p>
  )

  return (
    <ByVisitorOs
      mac={
        <p className="mt-3 text-xs leading-5 text-[#77736B]">
          <I18nText
            source={'Free to start · macOS 14+ · {p0}'}
            values={{
              p0: (
                <a
                  href={localizePath(DOWNLOAD_X64, locale)}
                  onClick={() =>
                    trackEvent('download_click', {
                      arch: 'x64',
                      placement: 'invite',
                    })
                  }
                  className={noteLink}
                >
                  {t('Intel Mac download')}
                </a>
              ),
            }}
          />
        </p>
      }
      windows={allDownloads}
      linux={allDownloads}
    />
  )
}

function PhoneApps() {
  return (
    <p className="mt-3 text-sm text-[#77736B]">
      <I18nText
        source={'On your phone? Get Enconvo for {p0} or {p1}.'}
        values={{
          p0: (
            <a
              href={IPHONE_APP_TESTFLIGHT_URL}
              onClick={() =>
                trackEvent('iphone_app_click', { placement: 'invite' })
              }
              target="_blank"
              rel="noreferrer"
              className={noteLink}
            >
              iPhone
            </a>
          ),
          p1: (
            <Link
              href="/android"
              onClick={() =>
                trackEvent('download_click', {
                  platform: 'android',
                  placement: 'invite',
                })
              }
              className={noteLink}
            >
              Android
            </Link>
          ),
        }}
      />
    </p>
  )
}

function RedeemNotice({ result }: { result: RedeemResult }) {
  return (
    <div
      role="status"
      className="mx-auto mt-6 flex max-w-xl items-start gap-3 rounded-2xl border border-[#E2DED5] bg-white p-4 text-start"
    >
      <InviteRedeemMessage result={result} />
    </div>
  )
}

function discountedCents(cents: number, percent: number): number {
  if (percent <= 0) return cents
  return Math.round((cents * (100 - percent)) / 100)
}

export default function InvitePage({
  code,
  status: initialStatus,
  friendDiscountPercent: initialDiscount,
  windowDays: initialWindowDays,
  referrerName: initialReferrerName,
  affiliateVia: initialAffiliateVia,
  isOwn: initialIsOwn,
  alreadyPaid: initialAlreadyPaid,
  canUpgrade: initialCanUpgrade,
  renderedAt,
}: InvitePageProps) {
  const { t, locale } = useI18n()
  const router = useRouter()

  const [status, setStatus] = useState(initialStatus)
  const [discountPercent, setDiscountPercent] = useState(initialDiscount)
  const [windowDays, setWindowDays] = useState(initialWindowDays)
  const [referrerName, setReferrerName] = useState(initialReferrerName)
  const [affiliateVia, setAffiliateVia] = useState(initialAffiliateVia)
  const [isOwn, setIsOwn] = useState(initialIsOwn)
  const [alreadyPaid, setAlreadyPaid] = useState(initialAlreadyPaid)
  const [canUpgrade, setCanUpgrade] = useState(initialCanUpgrade)
  const [signedIn, setSignedIn] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [redeemResult, setRedeemResult] = useState<RedeemResult | null>(() => {
    const outcome = getLastRedeemOutcome()
    return outcome?.code === code ? outcome : null
  })

  // Refresh code info on client when SSR timed out OR when signed in (so paid status is accurate).
  useEffect(() => {
    if (initialStatus === 'invalid') return
    let cancelled = false
    void supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return
      const token = data.session?.access_token
      if (token) setSignedIn(true)
      if (initialStatus === 'unknown' || token) {
        const result = await fetchInviteCode(code, undefined, token)
        if (cancelled || !result.ok) return
        if (typeof result.data.friend_discount_percent === 'number') {
          setDiscountPercent(result.data.friend_discount_percent)
        }
        if (typeof result.data.window_days === 'number' && result.data.window_days > 0) {
          setWindowDays(result.data.window_days)
        }
        if (result.data.referrer_name !== undefined) {
          setReferrerName(result.data.referrer_name ?? null)
        }
        setAffiliateVia(affiliateLinkCode(result.data))
        setStatus(result.data.valid ? 'valid' : 'invalid')
        if (typeof result.data.is_own === 'boolean') {
          setIsOwn(result.data.is_own)
        }
        if (typeof result.data.already_paid === 'boolean') {
          setAlreadyPaid(result.data.already_paid)
        }
        if (typeof result.data.can_upgrade === 'boolean') {
          setCanUpgrade(result.data.can_upgrade)
        }
        if (!result.data.valid) clearInviteCookie()
      }
    })
    return () => {
      cancelled = true
    }
  }, [code, initialStatus])

  // Start the referrer's `?via=` Affiliate journey so checkouts on this browser carry attribution.
  useEffect(() => {
    if (!affiliateVia || !router.isReady || router.query.via) return
    void router.replace(
      { pathname: router.pathname, query: { ...router.query, via: affiliateVia } },
      undefined,
      { shallow: true, scroll: false }
    )
  }, [affiliateVia, router])

  // Signed-in visitor click counts for last-click attribution when marketing consent is granted.
  useEffect(() => {
    if (status !== 'valid' || isOwn) return
    let cancelled = false
    let sent = false
    const send = () => {
      if (sent || cancelled || !hasConsent('marketing')) return
      sent = true
      void import('@/lib/supabase')
        .then(({ supabase: client }) => client.auth.getSession())
        .then(({ data: { session } }) => {
          if (!cancelled && session?.access_token)
            void recordInviteClick(session.access_token, code)
        })
        .catch(() => null)
    }
    send()
    const unsubscribe = onCookieConsentChange(send)
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [code, status])

  useInviteRedeemed((outcome) => {
    if (outcome.code !== code) return
    setRedeemResult(outcome)
    if (outcome.ok) setSignedIn(true)
  })

  const copyShareLink = async () => {
    const shareUrl = `${SITE_URL}/i/${encodeURIComponent(code)}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2000)
    } catch {}
  }

  const lt = lifetimePrices(renderedAt)
  const validUntilDate = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(renderedAt + windowDays * 24 * 60 * 60 * 1000))

  const hasDiscount = discountPercent > 0
  const inviterInitial = (referrerName?.trim()[0] || 'E').toUpperCase()
  const shareTitle = referrerName
    ? t('{p0} invited you to Enconvo', { p0: referrerName })
    : t('A friend invited you to Enconvo')
  const shareDescription = hasDiscount
    ? t(
        'Get {p0}% off your first Lifetime license or Plus, Pro or Max plan within {p1} days, applied automatically at checkout.',
        { p0: discountPercent, p1: windowDays }
      )
    : t(
        'Try Enconvo on Mac, Windows, Linux, and iPhone — AI productivity across every app.'
      )

  if (status === 'invalid') {
    return (
      <>
        <Head>
          <title>{t('Invite link not active - Enconvo')}</title>
        </Head>
        <div className="min-h-screen bg-[#F4F3EF] text-[#1C1B19]">
          <SiteNav />
          <main className="mx-auto max-w-[1040px] px-6 pb-24 pt-36">
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-[#77736B]">
              {t('Invitation')}
            </p>
            <h1 className="mt-4 max-w-2xl font-serif text-4xl font-semibold leading-tight sm:text-5xl">
              {t("This invite link isn't active")}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-[#3D3A35]">
              <I18nText
                source={
                  '{p0} Ask your friend for a new link, or start with Enconvo for free.'
                }
                values={{
                  p0: code ? (
                    <>
                      {t('The code ')}
                      <span dir="ltr" className="font-mono text-[#1C1B19]">
                        {code}
                      </span>{' '}
                      {t(" doesn't exist or is no longer in use.")}
                    </>
                  ) : (
                    t('The link looks incomplete.')
                  ),
                }}
              />
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <DownloadButton primary />
              <Link href="/" className={paperSecondary}>
                {t('See what Enconvo does')}
              </Link>
            </div>
            <DownloadNote />
          </main>
          <Footer />
        </div>
      </>
    )
  }

  const lifetimeCards = [
    { name: 'Standard', cents: lt.standard.cents, cta: t('Buy Standard') },
    { name: 'Premium', cents: lt.premium.cents, cta: t('Buy Premium') },
    { name: 'Teams', cents: lt.teams.cents, cta: t('Buy Teams') },
  ]
  const cloudCards = [
    { name: 'Plus', cents: SUBSCRIPTION_CENTS.monthly, cta: t('Subscribe to Plus') },
    { name: 'Pro', cents: SUBSCRIPTION_CENTS.pro_monthly, cta: t('Subscribe to Pro') },
    { name: 'Max', cents: SUBSCRIPTION_CENTS.max_monthly, cta: t('Subscribe to Max') },
  ]
  const premiumDiscounted = discountedCents(lt.premium.cents, discountPercent)
  const premiumSaved = lt.premium.cents - premiumDiscounted

  return (
    <>
      <Head>
        <title>{shareTitle}</title>
        <meta name="description" content={shareDescription} />
        <meta property="og:type" content="website" key="og:type" />
        <meta property="og:site_name" content="Enconvo" key="og:site_name" />
        <meta
          property="og:locale"
          content={openGraphLocales[locale]}
          key="og:locale"
        />
        <meta
          property="og:url"
          content={`${SITE_URL}/i/${code}`}
          key="og:url"
        />
        <meta property="og:title" content={shareTitle} key="og:title" />
        <meta
          property="og:description"
          content={shareDescription}
          key="og:description"
        />
        <meta property="og:image" content={OG_IMAGE} key="og:image" />
        <meta property="og:image:width" content="1200" key="og:image:width" />
        <meta property="og:image:height" content="630" key="og:image:height" />
        <meta
          name="twitter:card"
          content="summary_large_image"
          key="twitter:card"
        />
        <meta name="twitter:site" content="@enconvo_ai" key="twitter:site" />
        <meta name="twitter:title" content={shareTitle} key="twitter:title" />
        <meta
          name="twitter:description"
          content={shareDescription}
          key="twitter:description"
        />
        <meta name="twitter:image" content={OG_IMAGE} key="twitter:image" />
      </Head>
      <div className="min-h-screen bg-[#F4F3EF] text-[#1C1B19]">
        <SiteNav />
        <main className="mx-auto flex max-w-[1040px] flex-col gap-16 px-6 pb-20 pt-32 sm:pt-36">
          {isOwn ? (
            <header className="mx-auto flex max-w-[760px] flex-col items-center gap-5 text-center">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E2DED5] text-[13px] font-semibold text-[#3D3A35]"
                >
                  {inviterInitial}
                </span>
                <span className="font-mono text-xs uppercase tracking-[0.08em] text-[#77736B]">
                  {t('Your referral link')}
                </span>
              </div>
              <h1 className="font-serif text-4xl font-semibold leading-tight sm:text-[44px] sm:leading-[56px]">
                {t("This is your own referral link")}
              </h1>
              <p className="max-w-[600px] text-lg leading-7 text-[#3D3A35]">
                {hasDiscount
                  ? t(
                      "Share this link with friends so they get {p0}% off their first purchase and you earn 20% of every payment. You can't use your own referral discount.",
                      { p0: discountPercent }
                    )
                  : t(
                      'Share this link with friends to earn 20% of every payment. You can manage your link and rewards from your account.'
                    )}
              </p>
              <div className="mt-1 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void copyShareLink()}
                  className={paperPrimary}
                >
                  {copiedLink ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copiedLink ? t('Copied') : t('Share link with a friend')}
                </button>
                <Link href="/account" className={paperSecondary}>
                  {t('Go to your account')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </header>
          ) : alreadyPaid ? (
            <header className="mx-auto flex max-w-[760px] flex-col items-center gap-5 text-center">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E2DED5] text-[13px] font-semibold text-[#3D3A35]"
                >
                  {inviterInitial}
                </span>
                <span className="font-mono text-xs uppercase tracking-[0.08em] text-[#77736B]">
                  {referrerName ? (
                    <I18nText
                      source={'Invitation from {p0}'}
                      values={{ p0: <span dir="auto">{referrerName}</span> }}
                    />
                  ) : (
                    t('Friend invitation')
                  )}
                </span>
              </div>
              <h1 className="font-serif text-4xl font-semibold leading-tight sm:text-[44px] sm:leading-[56px]">
                {t(
                  "You already have Enconvo — the friend discount is for a first purchase"
                )}
              </h1>
              <p className="max-w-[600px] text-lg leading-7 text-[#3D3A35]">
                {canUpgrade
                  ? referrerName
                    ? t(
                        'You can still upgrade to a higher tier from your account, and {p0} will earn a referral reward on the upgrade.',
                        { p0: referrerName }
                      )
                    : t(
                        'You can still upgrade to a higher tier from your account, and your friend will earn a referral reward on the upgrade.'
                      )
                  : t(
                      'You can pass this link along to a friend who is new to Enconvo, or share your own referral link from your account.'
                    )}
              </p>
              <div className="mt-1 flex flex-wrap justify-center gap-3">
                <Link href="/account" className={paperPrimary}>
                  {canUpgrade ? t('See upgrade options') : t('Go to your account')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => void copyShareLink()}
                  className={paperSecondary}
                >
                  {copiedLink ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copiedLink ? t('Copied') : t('Share link with a friend')}
                </button>
              </div>
            </header>
          ) : (
            <>
              <header className="mx-auto flex max-w-[760px] flex-col items-center gap-5 text-center">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E2DED5] text-[13px] font-semibold text-[#3D3A35]"
                  >
                    {inviterInitial}
                  </span>
                  <span className="font-mono text-xs uppercase tracking-[0.08em] text-[#77736B]">
                    {referrerName ? (
                      <I18nText
                        source={'Invitation from {p0}'}
                        values={{ p0: <span dir="auto">{referrerName}</span> }}
                      />
                    ) : (
                      t('Friend invitation')
                    )}
                  </span>
                </div>

                <h1 className="font-serif text-4xl font-semibold leading-tight sm:text-[52px] sm:leading-[62px]">
                  {hasDiscount
                    ? referrerName
                      ? t(
                          '{p0} invited you to Enconvo — get {p1}% off your first purchase',
                          { p0: referrerName, p1: discountPercent }
                        )
                      : t(
                          'A friend invited you to Enconvo — get {p0}% off your first purchase',
                          { p0: discountPercent }
                        )
                    : shareTitle}
                </h1>

                <p className="max-w-[600px] text-lg leading-7 text-[#3D3A35]">
                  {hasDiscount
                    ? t(
                        'Within {p0} days of opening this link, buy any Lifetime license or Plus, Pro or Max plan and {p1}% off is applied automatically at checkout — no code to type.',
                        { p0: windowDays, p1: discountPercent }
                      )
                    : shareDescription}
                </p>

                {redeemResult && <RedeemNotice result={redeemResult} />}

                <div className="mt-1 flex flex-wrap justify-center gap-3">
                  <DownloadButton primary />
                  {signedIn ? (
                    <Link href="/account" className={paperSecondary}>
                      {t('Go to your account')}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  ) : (
                    <Link href="/register" className={paperSecondary}>
                      {hasDiscount
                        ? t('Create account, claim {p0}% off', {
                            p0: discountPercent,
                          })
                        : t('Create your account')}
                    </Link>
                  )}
                </div>

                <p className="text-[13px] leading-5 text-[#77736B]">
                  {t(
                    'Saved in this browser now and linked to your account when you sign up or sign in.'
                  )}
                  {!signedIn && (
                    <>
                      {' '}
                      <Link href="/login" className={noteLink}>
                        {t('Already have an account? Sign in')}
                      </Link>
                    </>
                  )}
                </p>
                <DownloadNote />
                <PhoneApps />
              </header>

              {hasDiscount && (
                <section
                  id="friend-pricing"
                  aria-labelledby="friend-pricing-title"
                  className="flex flex-col gap-7 rounded-[20px] border border-[#E2DED5] bg-white p-6 sm:p-10"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2
                      id="friend-pricing-title"
                      className="font-serif text-2xl font-semibold leading-9 sm:text-[28px]"
                    >
                      {t('Your friend prices')}
                    </h2>
                    <span className="inline-flex h-7 items-center rounded-full border border-[#E2DED5] px-3 text-[13px] text-[#3D3A35]">
                      {t('{p0}% off · Valid until {p1}', {
                        p0: discountPercent,
                        p1: validUntilDate,
                      })}
                    </span>
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="font-mono text-xs uppercase tracking-[0.08em] text-[#77736B]">
                      {t('Lifetime licenses · One-time payment')}
                    </div>
                    <div className="grid grid-cols-1 border-t border-[#E2DED5] sm:grid-cols-3">
                      {lifetimeCards.map((plan, idx) => {
                        const finalCents = discountedCents(
                          plan.cents,
                          discountPercent
                        )
                        return (
                          <div
                            key={plan.name}
                            className={`flex flex-col gap-1.5 py-5 ${
                              idx > 0
                                ? 'border-t border-[#E2DED5] sm:border-s sm:border-t-0 sm:ps-5'
                                : 'sm:pe-5'
                            }`}
                          >
                            <div className="text-[15px] font-semibold">
                              {plan.name}
                            </div>
                            <div className="flex items-baseline gap-2.5 tabular-nums">
                              <span className="font-serif text-[30px] font-semibold leading-9">
                                {usd(finalCents)}
                              </span>
                              <s className="text-[15px] text-[#77736B]">
                                {usd(plan.cents)}
                              </s>
                            </div>
                            <Link
                              href="/#pricing"
                              className="text-sm text-[#1C1B19] underline decoration-[#C9C4B8] underline-offset-4 hover:text-[#3D3A35]"
                            >
                              {plan.cta}
                            </Link>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="font-mono text-xs uppercase tracking-[0.08em] text-[#77736B]">
                      {t('Cloud plans · First month')}
                    </div>
                    <div className="grid grid-cols-1 border-t border-[#E2DED5] sm:grid-cols-3">
                      {cloudCards.map((plan, idx) => {
                        const finalCents = discountedCents(
                          plan.cents,
                          discountPercent
                        )
                        return (
                          <div
                            key={plan.name}
                            className={`flex flex-col gap-1.5 py-5 ${
                              idx > 0
                                ? 'border-t border-[#E2DED5] sm:border-s sm:border-t-0 sm:ps-5'
                                : 'sm:pe-5'
                            }`}
                          >
                            <div className="text-[15px] font-semibold">
                              {plan.name}
                            </div>
                            <div className="flex flex-wrap items-baseline gap-2 tabular-nums">
                              <span className="font-serif text-[30px] font-semibold leading-9">
                                {usd(finalCents)}
                              </span>
                              <s className="text-[15px] text-[#77736B]">
                                {usd(plan.cents)}
                              </s>
                              <span className="text-[13px] text-[#77736B]">
                                {t('first month, then {p0}/mo', {
                                  p0: usd(plan.cents),
                                })}
                              </span>
                            </div>
                            <Link
                              href="/#pricing"
                              className="text-sm text-[#1C1B19] underline decoration-[#C9C4B8] underline-offset-4 hover:text-[#3D3A35]"
                            >
                              {plan.cta}
                            </Link>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </section>
              )}

              <section
                aria-labelledby="how-title"
                className="flex flex-col gap-6"
              >
                <h2
                  id="how-title"
                  className="font-serif text-2xl font-semibold leading-9 sm:text-[28px]"
                >
                  {t('How it works')}
                </h2>
                <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
                  <div className="flex flex-col gap-2.5 border-t border-[#E2DED5] pt-4">
                    <div className="font-mono text-xs tracking-[0.08em] text-[#77736B]">
                      01
                    </div>
                    <h3 className="text-[17px] font-semibold leading-6">
                      {t('Create an Enconvo account')}
                    </h3>
                    <p className="text-[15px] leading-6 text-[#3D3A35]">
                      {t(
                        'Sign up or sign in in this browser and the invitation attaches to your account automatically.'
                      )}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5 border-t border-[#E2DED5] pt-4">
                    <div className="font-mono text-xs tracking-[0.08em] text-[#77736B]">
                      02
                    </div>
                    <h3 className="text-[17px] font-semibold leading-6">
                      {t('Choose a plan within {p0} days', { p0: windowDays })}
                    </h3>
                    <p className="text-[15px] leading-6 text-[#3D3A35]">
                      {t(
                        'Applies to any Lifetime license or the first period of a Cloud plan. Cloud points packs are excluded.'
                      )}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5 border-t border-[#E2DED5] pt-4">
                    <div className="font-mono text-xs tracking-[0.08em] text-[#77736B]">
                      03
                    </div>
                    <h3 className="text-[17px] font-semibold leading-6">
                      {hasDiscount
                        ? t('Get {p0}% off at checkout', { p0: discountPercent })
                        : t('Checkout automatically')}
                    </h3>
                    {hasDiscount && (
                      <div className="flex flex-col gap-1.5 rounded-[14px] border border-[#E2DED5] bg-white px-4 py-3.5 text-[13px] leading-5 tabular-nums">
                        <div className="flex justify-between gap-3 text-[#3D3A35]">
                          <span>{t('Premium Lifetime')}</span>
                          <span>{usd(lt.premium.cents)}</span>
                        </div>
                        <div className="flex justify-between gap-3 text-[#3D3A35]">
                          <span>
                            {t('Friend discount ({p0}%)', {
                              p0: discountPercent,
                            })}
                          </span>
                          <span>−{usd(premiumSaved)}</span>
                        </div>
                        <div className="flex justify-between gap-3 border-t border-[#E2DED5] pt-1.5 font-semibold">
                          <span>{t('Total')}</span>
                          <span>{usd(premiumDiscounted)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2DED5] pt-5 text-[13px] leading-5 text-[#77736B]">
            <span>
              <I18nText
                source={
                  'The friend discount applies to your first purchase only, one discount per checkout; a larger code or sale wins. Referral code: {p0}'
                }
                values={{
                  p0: (
                    <span dir="ltr" className="font-mono text-[#1C1B19]">
                      {code}
                    </span>
                  ),
                }}
              />
            </span>
            <Link href="/affiliate/terms" className={noteLink}>
              {t('Referral rules')}
            </Link>
          </footer>
        </main>
        <Footer />
      </div>
    </>
  )
}

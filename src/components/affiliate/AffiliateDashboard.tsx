import { I18nText } from '@/i18n/I18nText'
import { countKey, localizePath } from '@/i18n/locale'
import { useI18n } from '@/i18n/I18nProvider'
import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { Loader2, QrCode } from 'lucide-react'
import {
  acceptAffiliateTerms,
  AFFILIATE_TERMS_VERSION,
  affiliateLink,
  affiliateShortLink,
  affiliateSub,
  conversionRate,
  earningsPerVisitor,
  formatCents,
  formatDay,
  formatUtcDay,
  LINK_PAGES,
  affiliateLinkPage,
  referralLink,
  PAYOUT_METHOD_LABEL,
  recentlyCancelledPayout,
  savePayoutMethod,
  sentPayouts,
  SUPPORT_EMAIL,
  type AffiliateApplication,
  type AffiliateDashboard as Dashboard,
  type AffiliateDay,
  type AffiliatePeriod,
  type PayoutMethod,
} from '@/lib/affiliate-program'
import { AccountChanges, PayoutAccountNotice } from './AccountChanges'
import { Announcement, TeamMessage } from './Announcement'
import { ChangeCode } from './ChangeCode'
import { AffiliateKit } from './AffiliateKit'
import {
  AffiliateMonths,
  AffiliateSources,
  AffiliateTables,
} from './AffiliateTables'
import { AffiliateTraffic } from './AffiliateTraffic'
import { GettingStarted, startSteps } from './GettingStarted'
import { LatestVisits } from './LatestVisits'
import { LinkQr } from './LinkQr'
import { ProfileCard } from './ProfileCard'
import { BillingDetails } from './BillingDetails'
import { SinceLastVisit } from './SinceLastVisit'
import { offerTerms, type AffiliateOffer } from '@/lib/affiliate-offer'
import {
  card,
  CopyButton,
  fieldLabel,
  input,
  Notice,
  Pill,
  toolButton,
} from './ui'

// /affiliate for an approved (or suspended) Affiliate: the program's announcement, the first steps
// until its link earns, what changed since its last visit, its link (and changing its code), link
// builder and QR code, balances and when pending money becomes payable, link results overall and
// per sub ID, payout method, monthly statement, its referrals, commissions and payouts, its
// profile, the changes to its account, and the promotion kit. An Affiliate that hasn't accepted the
// current program terms is asked to first.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** The link builder's choice for a page it doesn't list, pasted as an address */
const OTHER_PAGE = 'other'

/**
 * What the Affiliate's audience gets from its promotion code, as the pricing section tells a
 * visitor its link brought (ADR 0090), so posts and videos can promise the right discount. Says
 * nothing while the code wouldn't take at Checkout, which the admins see and fix.
 */
function PromotionOffer({ code }: { code: string }) {
  const { t } = useI18n()

  const [offer, setOffer] = useState<AffiliateOffer | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch(`/api/affiliate/offer?via=${encodeURIComponent(code)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { offer?: AffiliateOffer | null } | null) => {
        if (!cancelled) setOffer(body?.offer ?? null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [code])
  if (!offer) return null
  return (
    <p className="mt-1 text-xs leading-5 text-content-muted">
      <I18nText
        source={
          "{p0} Your link applies it at checkout by itself, so mention the code mainly where a link can't go."
        }
        values={{
          p0: (
            <span className="text-content-body">
              {t('Your audience gets {offer}', { offer: t(offerTerms(offer)) })}
            </span>
          ),
        }}
      />
    </p>
  )
}

function LinkCard({
  code,
  formerCodes,
  promotionCode,
  paused,
  accessToken,
  codeChangeableAt,
  onChanged,
}: {
  code: string
  formerCodes: string[]
  promotionCode: string | null
  paused: boolean
  accessToken: string
  codeChangeableAt: string | null
  onChanged: (affiliate: AffiliateApplication) => void
}) {
  const { t, locale } = useI18n()

  const [path, setPath] = useState<string>('/')
  const [pageInput, setPageInput] = useState('')
  const [subInput, setSubInput] = useState('')
  const [qrOpen, setQrOpen] = useState(false)
  const sub = affiliateSub(subInput)
  const subInvalid = subInput.trim() !== '' && !sub
  const otherPage = path === OTHER_PAGE ? affiliateLinkPage(pageInput) : null
  const pageInvalid =
    path === OTHER_PAGE && pageInput.trim() !== '' && !otherPage
  const page = path === OTHER_PAGE ? otherPage ?? '/' : path
  const link = referralLink(code)
  const codeAt = link.lastIndexOf('/') + 1
  const built = affiliateLink(code, page, sub)
  const shortLink = affiliateShortLink(code)
  return (
    <section className={`${card} p-6`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="text-sm text-content-muted">{t('Your link')}</div>
          <div
            className={`mt-1 break-words font-mono text-lg sm:truncate ${
              paused ? 'text-content-muted line-through' : 'text-content'
            }`}
          >
            {/* On phones the link wraps before the code so it stays in one piece. */}
            {link.slice(0, codeAt)}
            <wbr />
            {link.slice(codeAt)}
          </div>
        </div>
        {!paused && <CopyButton text={link} />}
      </div>
      {!paused && (
        <ChangeCode
          code={code}
          accessToken={accessToken}
          changeableAt={codeChangeableAt}
          onChanged={onChanged}
        />
      )}
      {formerCodes.length > 0 && (
        <p className="mt-2 text-xs leading-5 text-content-muted">
          <I18nText
            source={'Links you already shared with {p0} still count as yours.'}
            values={{
              p0: formerCodes.map((former, i) => (
                <span key={former}>
                  {i > 0 && ', '}
                  <span className="font-mono text-content-body">
                    ?via={former}
                  </span>
                </span>
              )),
            }}
          />
        </p>
      )}
      <div className="mt-5 flex flex-col gap-4 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="text-sm text-content-muted">{t('Short link')}</div>
          <div
            className={`mt-1 break-all font-mono text-lg ${
              paused ? 'text-content-muted line-through' : 'text-content'
            }`}
          >
            {shortLink.replace(/^https:\/\//, '')}
          </div>
          <p className="mt-1 text-xs leading-5 text-content-muted">
            <I18nText
              source={
                'Easy to say out loud or print. It opens the home page and counts the same as your link. Add a sub ID after it, such as {p0}.'
              }
              values={{
                p0: (
                  <span className="break-all font-mono text-content-body">
                    /go/{code}/podcast
                  </span>
                ),
              }}
            />
          </p>
        </div>
        {!paused && <CopyButton text={shortLink} />}
      </div>
      {promotionCode && (
        <div className="mt-5 flex flex-col gap-4 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-sm text-content-muted">
              {t('Your promotion code')}
            </div>
            <div
              className={`mt-1 font-mono text-lg ${
                paused ? 'text-content-muted line-through' : 'text-content'
              }`}
            >
              {promotionCode.toUpperCase()}
            </div>
            <p className="mt-1 text-xs leading-5 text-content-muted">
              {t(
                'Customers who enter it at checkout count as yours, even if they never opened your link. Handy for podcasts and videos.'
              )}
            </p>
            {!paused && <PromotionOffer code={code} />}
          </div>
          {!paused && (
            <CopyButton text={promotionCode.toUpperCase()} label={t('Copy')} />
          )}
        </div>
      )}
      {!paused && (
        <div className="mt-6 border-t border-hairline pt-5">
          <h3 className="text-sm font-medium text-content">
            {t('Build a link')}
          </h3>
          <p className="mt-1 text-xs leading-5 text-content-muted">
            <I18nText
              source={
                'Adding {p0} to any enconvo.com page works the same way. A sub ID such as {p1} or {p2} shows which of your channels brings customers.'
              }
              values={{
                p0: (
                  <span className="font-mono text-content-body">
                    ?via={code}
                  </span>
                ),
                p1: (
                  <span className="font-mono text-content-body">youtube</span>
                ),
                p2: (
                  <span className="font-mono text-content-body">
                    newsletter
                  </span>
                ),
              }}
            />
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-[13rem_minmax(0,16rem)]">
            <label className="block">
              <span className="text-xs text-content-muted">{t('Page')}</span>
              <select
                value={path}
                onChange={(e) => setPath(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#2C3033] bg-[#0B0C0D] px-3 text-sm text-content focus:border-signal-green focus:outline-none"
              >
                {LINK_PAGES.map((option) => (
                  <option key={option.path} value={option.path}>
                    {t(option.label)}
                  </option>
                ))}
                <option value={OTHER_PAGE}>{t('Another page…')}</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-content-muted">
                {t('Sub ID (optional)')}
              </span>
              <input
                value={subInput}
                onChange={(e) => setSubInput(e.target.value)}
                maxLength={64}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="youtube"
                aria-invalid={subInvalid}
                aria-describedby={
                  subInvalid ? 'affiliate-sub-error' : undefined
                }
                className={`mt-1.5 h-10 w-full rounded-lg border bg-[#0B0C0D] px-3 font-mono text-sm text-content placeholder:text-content-ash focus:outline-none ${
                  subInvalid
                    ? 'border-signal-red'
                    : 'border-[#2C3033] focus:border-signal-green'
                }`}
              />
            </label>
          </div>
          {path === OTHER_PAGE && (
            <label className="mt-3 block">
              <span className="text-xs text-content-muted">
                {t('Page address')}
              </span>
              <input
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                maxLength={500}
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder={t('https://enconvo.com/use-cases')}
                aria-invalid={pageInvalid}
                aria-describedby={
                  pageInvalid ? 'affiliate-page-error' : undefined
                }
                className={`mt-1.5 h-10 w-full rounded-lg border bg-[#0B0C0D] px-3 font-mono text-sm text-content placeholder:text-content-ash focus:outline-none ${
                  pageInvalid
                    ? 'border-signal-red'
                    : 'border-[#2C3033] focus:border-signal-green'
                }`}
              />
            </label>
          )}
          {pageInvalid && (
            <p
              id="affiliate-page-error"
              className="mt-2 text-xs text-signal-red"
            >
              {t(
                'Paste the address of a page on enconvo.com. The link opens the home page until then.'
              )}
            </p>
          )}
          {subInvalid && (
            <p
              id="affiliate-sub-error"
              className="mt-2 text-xs text-signal-red"
            >
              {t(
                "Use letters, digits, dots, dashes or underscores, starting with a letter or digit. It's left out of the link until then."
              )}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <div className="flex min-w-0 flex-1 items-center gap-3 rounded-lg bg-[#141617] px-3">
              <span className="min-w-0 flex-1 truncate py-2.5 font-mono text-sm text-content-body">
                {built}
              </span>
            </div>
            <CopyButton text={built} label={t('Copy')} />
            <button
              type="button"
              onClick={() => setQrOpen(!qrOpen)}
              aria-expanded={qrOpen}
              aria-controls="affiliate-qr"
              className={toolButton}
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              {t('QR code')}
            </button>
          </div>
          {qrOpen && (
            <LinkQr
              id="affiliate-qr"
              link={built}
              sub={sub}
              fileName={[
                'enconvo',
                code,
                page
                  .replace(/[^a-z0-9]+/gi, '-')
                  .replace(/^-+|-+$/g, '')
                  .slice(0, 40),
                sub,
                'qr',
              ]
                .filter(Boolean)
                .join('-')}
            />
          )}
        </div>
      )}
    </section>
  )
}

/** Referrals in review: why a commission says so, and whether it holds up the payout. Never which referral looked like what. */
function Review({ data }: { data: Dashboard }) {
  const { t, locale } = useI18n()

  const review = data.review
  if (!review || review.referrals <= 0) return null
  return (
    <Notice
      tone={review.holds_payout ? 'warn' : 'info'}
      title={t(
        countKey(locale, review.referrals, {
          one: '{p0} referral in review',
          few: '{p0} referrals in review (2–4)',
          other: '{p0} referrals in review',
        }),
        { p0: review.referrals }
      )}
    >
      {t('We review referrals that look like your own purchases, as the')}{' '}
      <Link
        href="/affiliate/terms"
        className="text-signal-blue hover:underline"
      >
        {t('program terms')}
      </Link>{' '}
      {t('say. ')}
      {formatCents(review.amount, { ...{}, locale })}{' '}
      {t(' of commission waits for that review')}
      {review.holds_payout
        ? t(', and your next payout goes out once it is done')
        : ''}
      {t('. A referral we clear is paid as usual; one we void is taken back.')}
    </Notice>
  )
}

/** A payout Enconvo cancelled lately: the money never arrived, so the Affiliate should check where it goes. */
export function CancelledPayoutNotice({ data }: { data: Dashboard }) {
  const { t, locale } = useI18n()

  const payout = recentlyCancelledPayout(data.payouts)
  if (!payout) return null
  return (
    <Notice
      tone="warn"
      title={t('We cancelled your {p0} payout of {p1}', {
        p0: formatCents(payout.amount, { locale }),
        p1: formatDay(payout.paid_at, locale),
      })}
      action={
        <a
          href="#payout"
          className="flex-none text-sm font-medium text-signal-blue hover:underline"
        >
          {t('Check payout method')}
        </a>
      }
    >
      {payout.cancel_reason && (
        <span className="block text-content-body">{payout.cancel_reason}</span>
      )}
      {t(
        'The commissions it covered are back in your balance, and a later payout sends them. Check that your payout method is right; questions go to '
      )}
      <a
        href={localizePath(`mailto:${SUPPORT_EMAIL}`, locale)}
        className="text-signal-blue hover:underline"
      >
        {SUPPORT_EMAIL}
      </a>
      .
    </Notice>
  )
}

function Balances({
  data,
  payoutMethodSet,
}: {
  data: Dashboard
  payoutMethodSet: boolean
}) {
  const { t, locale } = useI18n()

  const b = data.balances
  const reserved = Math.max(0, b.reserved ?? 0)
  const minimum = data.program.minimum_payout
  const last = sentPayouts(data.payouts)[0]
  const net = b.earned - b.reversed
  const short = minimum - b.payable
  const tiles = [
    {
      label: 'Payable now',
      value: b.payable,
      accent: true,
      note:
        b.payable <= 0
          ? reserved > 0
            ? t('{p0} processing', { p0: formatCents(reserved, { locale }) })
            : 'Nothing payable yet'
          : data.review?.holds_payout
          ? 'On hold until we finish a review'
          : short > 0
          ? `${formatCents(short, {
              ...{},
              locale,
            })} more to reach the ${formatCents(minimum, {
              ...{ cents: false },
              locale,
            })} minimum`
          : payoutMethodSet
          ? 'In the next monthly payout'
          : 'Add a payout method to get paid',
    },
    {
      label: 'Pending',
      value: b.pending,
      note: `Lifetime license commissions inside the ${data.program.hold_days}-day refund window`,
    },
    {
      label: 'Paid out',
      value: b.paid,
      note:
        reserved > 0
          ? t('{p0} processing', { p0: formatCents(reserved, { locale }) })
          : last
          ? `Last payout ${formatDay(last.paid_at, locale)} by ${
              PAYOUT_METHOD_LABEL[last.method] ?? last.method
            }`
          : 'No payouts yet',
    },
    {
      label: 'Earned all time',
      value: net,
      note:
        b.reversed > 0
          ? `After ${formatCents(b.reversed, {
              ...{},
              locale,
            })} taken back by refunds, disputes, voids and deductions`
          : b.earned > 0
          ? 'No refunds so far'
          : 'Every commission adds up here',
    },
  ]
  return (
    <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className={`${card} p-4 sm:p-5`}>
          <div className="text-sm text-content-muted">{t(tile.label)}</div>
          <div
            className={`mt-2 text-2xl font-semibold tabular-nums sm:text-3xl ${
              tile.accent && tile.value > 0
                ? 'text-signal-green'
                : 'text-content'
            }`}
          >
            {formatCents(tile.value, { ...{}, locale })}
          </div>
          <div className="mt-2 text-xs leading-5 text-content-muted">
            {t(tile.note)}
          </div>
          {tile.accent && short > 0 && b.payable > 0 && (
            <div
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#1B1E20]"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-signal-green"
                style={{
                  width: `${Math.min(100, (b.payable / minimum) * 100)}%`,
                }}
              />
            </div>
          )}
        </div>
      ))}
    </section>
  )
}

const utcDay = (day: string, locale: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

const RELEASES_SHOWN = 5

function Releases({ data }: { data: Dashboard }) {
  const { t, locale } = useI18n()

  const [expanded, setExpanded] = useState(false)
  const releases = data.releases ?? []
  const b = data.balances
  if (!b || releases.length === 0) return null
  const minimum = data.program.minimum_payout
  let payable = b.payable
  const rows = releases.map((release) => ({
    ...release,
    payable: (payable += release.amount),
  }))
  // Mark the day the balance reaches the minimum for good, not one a later deduction undoes.
  let from = rows.length
  while (from > 0 && rows[from - 1].payable >= minimum) from--
  const reaches =
    from < rows.length && (from > 0 || b.payable < minimum)
      ? rows[from].day
      : null
  const shown = expanded ? rows : rows.slice(0, RELEASES_SHOWN)
  const short = minimum - payable
  return (
    <section className={card}>
      <div className="px-6 pt-5">
        <h2 className="text-lg font-semibold text-content">{t('Coming up')}</h2>
        <p className="mt-1 text-sm leading-6 text-content-muted">
          <I18nText
            source={
              'Subscription commissions are payable at once. Lifetime license commissions become payable when their {p0}-day refund window ends, and a refund before then still lowers them.'
            }
            values={{ p0: data.program.hold_days }}
          />
        </p>
      </div>
      <ol className="mt-3 divide-y divide-hairline border-t border-hairline">
        {shown.map((row) => (
          <li
            key={row.day}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 px-6 py-3 text-sm sm:gap-x-4"
          >
            <span className="w-14 flex-none text-content-body sm:w-16">
              {utcDay(row.day, locale)}
            </span>
            <span
              className={`w-20 flex-none text-right font-medium tabular-nums sm:w-24 ${
                row.amount < 0 ? 'text-signal-yellow' : 'text-signal-green'
              }`}
            >
              {row.amount < 0
                ? t('−{p0}', { p0: formatCents(-row.amount, { locale }) })
                : t('+{p0}', { p0: formatCents(row.amount, { locale }) })}
            </span>
            <span className="min-w-0 flex-1 whitespace-nowrap text-content-muted">
              <I18nText
                source={'Payable then {p0}'}
                values={{
                  p0: (
                    <span className="tabular-nums text-content-body">
                      {formatCents(row.payable, { ...{}, locale })}
                    </span>
                  ),
                }}
              />
            </span>
            {row.day === reaches && (
              <Pill tone="green">
                {t('Reaches the ')}
                {formatCents(minimum, { ...{ cents: false }, locale })}{' '}
                {t(' minimum')}
              </Pill>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-6 py-4 text-xs leading-5 text-content-muted">
        <span>
          {short > 0
            ? t(
                'Even with all of it, your balance stays {p0} short of the {p1} minimum. It carries over until it gets there.',
                {
                  p0: formatCents(short, { locale }),
                  p1: formatCents(minimum, { cents: false, locale }),
                }
              )
            : t(
                'We pay early each month, once your payable balance is at the minimum.'
              )}
        </span>
        {rows.length > RELEASES_SHOWN && (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="font-medium text-signal-blue hover:underline"
          >
            {expanded
              ? t('Show fewer')
              : t(
                  countKey(locale, rows.length, {
                    one: 'Show {p0} day',
                    few: 'Show all {p0} days (2–4)',
                    other: 'Show all {p0} days',
                  }),
                  { p0: rows.length }
                )}
          </button>
        )}
      </div>
    </section>
  )
}

function Activity({ data }: { data: Dashboard }) {
  const { t, locale } = useI18n()

  const periods: AffiliatePeriod[] = data.periods ?? []
  // Days of the period shown, 0 for all time: the last 30 days, or all time from a Worker without periods.
  const [shown, setShown] = useState(() =>
    periods.some((p) => p.days === 30) ? 30 : 0
  )
  const period = periods.find((p) => p.days === shown) ?? null
  const daily: AffiliateDay[] = data.daily ?? []
  // The chart shows the period's days, and every day there is (the last 90) for all time.
  const days = period ? daily.slice(-period.days) : daily
  const totals = data.totals ?? { visitors: 0, signups: 0, customers: 0 }
  const results = period ?? totals
  const sums = days.reduce(
    (sum, d) => ({
      visitors: sum.visitors + d.visitors,
      signups: sum.signups + d.signups,
      purchases: sum.purchases + d.purchases,
    }),
    {
      visitors: 0,
      signups: 0,
      purchases: 0,
    }
  )
  const max = Math.max(1, ...days.map((d) => d.visitors))
  const stats = [
    { label: 'Visitors', value: results.visitors.toLocaleString(locale) },
    // A Worker that doesn't count downloads yet sends none, and the dashboard leaves the step out.
    results.downloads !== undefined && {
      label: 'Downloaded the app',
      value: results.downloads.toLocaleString(locale),
      hint: `People from your link who clicked to download the app${
        period ? ` in the last ${period.days} days` : ''
      }, each counted once.`,
    },
    { label: 'Signed up', value: results.signups.toLocaleString(locale) },
    {
      label: 'Customers',
      value: results.customers.toLocaleString(locale),
      hint: period
        ? `People who bought through your link in the last ${period.days} days.`
        : undefined,
    },
    {
      label: 'Visitor → customer',
      value:
        (period
          ? conversionRate(period.visitors, period.converted)
          : conversionRate(totals.visitors, totals.customers)) ?? '—',
      hint: period
        ? `Of the people who opened your link in the last ${period.days} days, the share who have bought.`
        : undefined,
    },
    {
      label: 'Earned per visitor',
      value:
        earningsPerVisitor(results.visitors, results.commission, locale) ?? '—',
    },
    period
      ? {
          label: 'Commission',
          value: formatCents(period.commission, { ...{}, locale }),
          hint: `What your link earned in the last ${period.days} days, net of refunds. Customers of your promotion code alone and adjustments are left out.`,
        }
      : {
          label: 'From renewals a month',
          value: totals.recurring
            ? `≈${formatCents(totals.recurring, { ...{}, locale })}`
            : '—',
          hint: totals.recurring
            ? `About what the Cloud plans that renew earn you each month: each customer's latest payment at your current rate, a yearly plan spread over 12 months. Discounts, upgrades and cancellations change it.`
            : 'Customers whose Cloud plan renews earn you commission on every renewal; about how much a month shows here.',
        },
  ].filter(Boolean) as { label: string; value: string; hint?: string }[]
  return (
    <section className={`${card} p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-content">
          {t("Your link's results")}
        </h2>
        {periods.length > 0 ? (
          <div
            role="group"
            aria-label={t('Period')}
            className="flex rounded-lg border border-hairline p-0.5 text-xs"
          >
            {[...periods.map((p) => p.days), 0].map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={shown === option}
                onClick={() => setShown(option)}
                className={`min-h-[28px] whitespace-nowrap rounded-md px-2.5 font-medium transition-colors ${
                  shown === option
                    ? 'bg-white/[0.08] text-content'
                    : 'text-content-muted hover:text-content'
                }`}
              >
                {option
                  ? t(
                      countKey(locale, option, {
                        one: '{p0} day',
                        few: '{p0} days (2–4)',
                        other: '{p0} days',
                      }),
                      { p0: option }
                    )
                  : t('All time')}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-xs text-content-muted">{t('All time')}</span>
        )}
      </div>
      <dl
        className={`mt-4 grid grid-cols-2 gap-4 ${
          stats.length > 6 ? 'sm:grid-cols-4' : 'sm:grid-cols-3 xl:grid-cols-6'
        }`}
      >
        {stats.map((stat) => (
          <div key={stat.label} title={t(stat.hint)}>
            <dd className="text-2xl font-semibold tabular-nums text-content">
              {stat.value}
            </dd>
            <dt className="mt-1 text-xs text-content-muted">{t(stat.label)}</dt>
          </div>
        ))}
      </dl>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-content">
          {t(
            countKey(locale, days.length, {
              one: 'Last {p0} day',
              few: 'Last {p0} days (2–4)',
              other: 'Last {p0} days',
            }),
            { p0: days.length }
          )}
        </h3>
        <div className="flex flex-wrap gap-x-4 gap-y-1 whitespace-nowrap text-xs text-content-muted">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm bg-[#2E4A5C]"
              aria-hidden="true"
            />
            {t('Visitors')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm bg-signal-blue"
              aria-hidden="true"
            />
            {t('Sign-ups')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full bg-signal-green"
              aria-hidden="true"
            />
            {t('Purchases')}
          </span>
        </div>
      </div>
      <div
        className={`relative mt-4 flex h-32 items-end ${
          days.length > 31 ? 'gap-px' : 'gap-0.5 sm:gap-1'
        }`}
        role="img"
        aria-label={t(
          'Last {p0} days: {p1} visits, {p2} sign-ups, {p3} purchases.',
          {
            p0: days.length,
            p1: sums.visitors,
            p2: sums.signups,
            p3: sums.purchases,
          }
        )}
      >
        {sums.visitors === 0 && (
          <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-content-muted">
            <I18nText
              source={
                'No visits in the last {p0} days. Share your link and visits appear here as they happen.'
              }
              values={{ p0: days.length }}
            />
          </p>
        )}
        {days.map((d) => (
          <div
            key={d.day}
            className="relative flex h-full min-w-0 flex-1 flex-col justify-end"
            title={t('{p0}: {p1} visitors, {p2} sign-ups, {p3} purchases', {
              p0: utcDay(d.day, locale),
              p1: d.visitors,
              p2: d.signups,
              p3: d.purchases,
            })}
          >
            {d.purchases > 0 && (
              <span
                className="mx-auto mb-1 h-1.5 w-1.5 flex-none rounded-full bg-signal-green"
                aria-hidden="true"
              />
            )}
            <div
              className="relative w-full rounded-t-sm bg-[#2E4A5C]"
              style={{
                height: `${Math.max(
                  d.visitors > 0 ? 3 : 1,
                  (d.visitors / max) * 100
                )}%`,
              }}
            >
              {d.signups > 0 && (
                <div
                  className="absolute inset-x-0 bottom-0 rounded-t-sm bg-signal-blue"
                  style={{
                    height: `${Math.min(
                      100,
                      Math.max(8, (d.signups / Math.max(1, d.visitors)) * 100)
                    )}%`,
                  }}
                />
              )}
            </div>
          </div>
        ))}
      </div>
      {days.length > 0 && (
        <div className="mt-2 flex justify-between text-xs text-content-ash">
          <span>{utcDay(days[0].day, locale)}</span>
          <span>{utcDay(days[days.length - 1].day, locale)}</span>
        </div>
      )}
    </section>
  )
}

/**
 * Whether the account accepted the program terms as they are now: a version on or after
 * AFFILIATE_TERMS_VERSION, or, from a page that didn't say which version, a day on or after it.
 * Unknown (true) from a Worker that doesn't report acceptance.
 */
function acceptedCurrentTerms(affiliate: AffiliateApplication): boolean {
  if (affiliate.terms_accepted_at === undefined) return true
  if (!affiliate.terms_accepted_at) return false
  const accepted =
    affiliate.terms_version ??
    new Date(affiliate.terms_accepted_at).toISOString().slice(0, 10)
  return accepted >= AFFILIATE_TERMS_VERSION
}

function TermsNotice({
  affiliate,
  accessToken,
  onAccepted,
}: {
  affiliate: AffiliateApplication
  accessToken: string
  onAccepted: (affiliate: AffiliateApplication) => void
}) {
  const { t, locale } = useI18n()

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const never = !affiliate.terms_accepted_at

  async function accept() {
    if (saving) return
    setSaving(true)
    setError(null)
    const result = await acceptAffiliateTerms(accessToken)
    setSaving(false)
    if (result.ok) onAccepted(result.data)
    else setError(result.message)
  }

  const terms = (
    <Link href="/affiliate/terms" className="text-signal-blue hover:underline">
      {t('Affiliate program terms')}
    </Link>
  )
  return (
    <Notice
      tone="warn"
      title={
        never ? t('Accept the program terms') : t('The program terms changed')
      }
      action={
        <button
          type="button"
          onClick={accept}
          disabled={saving}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-hairline bg-surface-elevated px-4 text-sm font-medium text-content transition-colors hover:border-hairline-strong hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t('I accept the terms')}
        </button>
      }
    >
      {never ? (
        <>
          {t('You joined the program without accepting the ')}
          {terms}{' '}
          {t(
            ' on this site, so your account has no record of it. Read them, then accept them. Your link keeps earning either way, but we ask for this before we send a payout.'
          )}
        </>
      ) : (
        <>
          {t('We updated the ')}
          {terms} {t(' on ')}
          {formatUtcDay(AFFILIATE_TERMS_VERSION, locale)}
          {t(
            '. Read them, then accept them to keep your record current. Commissions already recorded are paid under the terms in place when they were earned.'
          )}
        </>
      )}
      {error && (
        <span role="alert" className="mt-2 block text-xs text-signal-red">
          {t(error)}
        </span>
      )}
    </Notice>
  )
}

function PayoutMethodCard({
  affiliate,
  accessToken,
  minimum,
  onSaved,
}: {
  affiliate: AffiliateApplication
  accessToken: string
  minimum: number
  onSaved: (affiliate: AffiliateApplication) => void
}) {
  const { t, locale } = useI18n()

  const [method, setMethod] = useState<PayoutMethod>(
    affiliate.payout_method ?? 'paypal'
  )
  const [account, setAccount] = useState(affiliate.payout_account ?? '')
  const [acceptTerms, setAcceptTerms] = useState(
    acceptedCurrentTerms(affiliate)
  )
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{
    error: boolean
    text: string
  } | null>(null)
  const isPoints = method === 'points'
  const needsTerms = !isPoints && !acceptedCurrentTerms(affiliate)
  const unchanged =
    method === affiliate.payout_method &&
    (isPoints || account.trim() === (affiliate.payout_account ?? ''))
  const valid =
    (isPoints || EMAIL.test(account.trim())) && (!needsTerms || acceptTerms)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!valid || unchanged || saving) return
    setSaving(true)
    setMessage(null)
    const result = await savePayoutMethod(
      accessToken,
      method,
      isPoints ? null : account.trim(),
      needsTerms
        ? { accept_terms: true, terms_version: AFFILIATE_TERMS_VERSION }
        : undefined
    )
    setSaving(false)
    if (result.ok) {
      onSaved(result.data)
      setMessage({ error: false, text: 'Saved. Future payouts go here.' })
    } else {
      setMessage({ error: true, text: result.message })
    }
  }

  return (
    <form id="payout" onSubmit={save} className={`scroll-mt-28 ${card} p-6`}>
      <h2 className="text-lg font-semibold text-content">
        {t('Payout method')}
      </h2>
      <div
        role="radiogroup"
        aria-label={t('Payout method')}
        className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-[#0B0C0D] p-1"
      >
        {(['points', 'paypal', 'wise'] as PayoutMethod[]).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={method === key}
            onClick={() => {
              setMethod(key)
              setMessage(null)
            }}
            className={`min-h-[40px] rounded-lg px-2 text-sm font-medium transition-colors ${
              method === key
                ? 'bg-content text-canvas'
                : 'text-content-body hover:text-content'
            }`}
          >
            {t(PAYOUT_METHOD_LABEL[key])}
          </button>
        ))}
      </div>
      {!isPoints && (
        <label className="mt-4 block">
          <span className={fieldLabel}>
            <I18nText
              source={'{p0} account email'}
              values={{ p0: PAYOUT_METHOD_LABEL[method] }}
            />
          </span>
          <input
            className={`${input} mt-2`}
            type="email"
            value={account}
            onChange={(e) => {
              setAccount(e.target.value)
              setMessage(null)
            }}
            maxLength={200}
            autoComplete="email"
            placeholder={t('you@example.com')}
          />
        </label>
      )}
      {needsTerms && (
        <label className="mt-4 flex items-start gap-2.5 text-xs text-content-body">
          <input
            type="checkbox"
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-hairline bg-[#0B0C0D]"
          />
          <span>
            <I18nText
              source={'I agree to the {p0} for cash payouts.'}
              values={{
                p0: (
                  <Link
                    href="/affiliate/terms"
                    target="_blank"
                    className="text-signal-blue hover:underline"
                  >
                    {t('Referral terms')}
                  </Link>
                ),
              }}
            />
          </span>
        </label>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!valid || unchanged || saving}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-hairline bg-surface-elevated px-4 text-sm font-medium text-content transition-colors hover:border-hairline-strong hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t('Save payout method')}
        </button>
        {message && (
          <span
            role="status"
            className={`text-xs ${
              message.error ? 'text-signal-red' : 'text-signal-green'
            }`}
          >
            {t(message.text)}
          </span>
        )}
      </div>
      <p className="mt-4 text-xs leading-5 text-content-muted">
        {isPoints ? (
          t('Automatic on release ($1 = 50,000 points), no minimum, no forms.')
        ) : (
          <I18nText
            source={
              'We pay early each month, in USD, once your payable balance is {p0} or more. Smaller balances carry over. {p1} may charge its own fees on receipt. If you change the account after a payout, we may confirm the change with you before paying the new one.'
            }
            values={{
              p0: formatCents(minimum, { ...{ cents: false }, locale }),
              p1: PAYOUT_METHOD_LABEL[method],
            }}
          />
        )}
      </p>
    </form>
  )
}

export function AffiliateDashboard({
  data,
  accessToken,
  email,
  onAffiliateChanged,
}: {
  data: Dashboard
  accessToken: string
  email: string | null
  onAffiliateChanged: (affiliate: AffiliateApplication) => void
}) {
  const { t, locale } = useI18n()

  const affiliate = data.affiliate
  const suspended = affiliate.status === 'suspended'
  const isPointsMethod = affiliate.payout_method === 'points'
  const payoutMethodSet =
    isPointsMethod || !!(affiliate.payout_method && affiliate.payout_account)
  const termsAccepted = isPointsMethod || acceptedCurrentTerms(affiliate)
  // A new Affiliate's steps cover the payout method, so the warning waits until the link earns.
  const starting = !suspended && startSteps(data, termsAccepted) !== null

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold text-content sm:text-4xl">
            {t('Affiliate dashboard')}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-content-muted">
            {suspended ? (
              <Pill tone="red">{t('Paused')}</Pill>
            ) : (
              <Pill tone="green">{t('Approved')}</Pill>
            )}
            <span>
              <I18nText
                source={'{p0}% commission'}
                values={{ p0: affiliate.commission_rate }}
              />
            </span>
            {affiliate.approved_at && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {t('Approved ')}
                  {formatDay(affiliate.approved_at, locale)}
                </span>
              </>
            )}
            {email && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{email}</span>
              </>
            )}
          </div>
        </div>
        <Link
          href="/affiliate/terms"
          className="text-sm text-signal-blue hover:underline"
        >
          {t('Program terms')}
        </Link>
      </header>

      {suspended && (
        <Notice tone="error" title={t('Your Affiliate link is paused')}>
          {t(
            "New payments through your link don't earn commissions right now. Your existing balance and records stay here. Email "
          )}
          <a
            href={localizePath(`mailto:${SUPPORT_EMAIL}`, locale)}
            className="text-signal-blue hover:underline"
          >
            {SUPPORT_EMAIL}
          </a>{' '}
          {t(' from this account if you have questions.')}
        </Notice>
      )}
      <TeamMessage message={affiliate.message} />
      {!termsAccepted && (
        <TermsNotice
          affiliate={affiliate}
          accessToken={accessToken}
          onAccepted={onAffiliateChanged}
        />
      )}
      {!suspended && !starting && !payoutMethodSet && (
        <Notice
          tone="warn"
          title={t('Add where we should send your payouts')}
          action={
            <a
              href="#payout"
              className="flex-none text-sm font-medium text-signal-blue hover:underline"
            >
              {t('Add payout method')}
            </a>
          }
        >
          {t(
            "We can't pay commissions until you add a PayPal or Wise account."
          )}
        </Notice>
      )}
      <PayoutAccountNotice changes={data.account_changes} />
      <CancelledPayoutNotice data={data} />
      <Announcement announcement={data.announcement} />
      {starting && <GettingStarted data={data} termsAccepted={termsAccepted} />}
      <SinceLastVisit data={data} />

      <LinkCard
        code={affiliate.code}
        formerCodes={data.former_codes ?? []}
        promotionCode={affiliate.promotion_code ?? null}
        paused={suspended}
        accessToken={accessToken}
        codeChangeableAt={data.code_changeable_at ?? null}
        onChanged={onAffiliateChanged}
      />
      <Review data={data} />
      <Balances data={data} payoutMethodSet={payoutMethodSet} />
      <Releases data={data} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Activity data={data} />
        <PayoutMethodCard
          affiliate={affiliate}
          accessToken={accessToken}
          minimum={data.program.minimum_payout}
          onSaved={onAffiliateChanged}
        />
      </div>
      <AffiliateSources data={data} />
      <AffiliateTraffic data={data} />
      <LatestVisits visits={data.recent_visits ?? []} />
      <AffiliateMonths data={data} />
      <AffiliateTables data={data} accessToken={accessToken} />
      <ProfileCard
        affiliate={affiliate}
        accessToken={accessToken}
        onSaved={onAffiliateChanged}
      />
      <BillingDetails
        affiliate={affiliate}
        accessToken={accessToken}
        onSaved={onAffiliateChanged}
      />
      <AccountChanges data={data} />
      {!suspended && <AffiliateKit code={affiliate.code} />}
    </div>
  )
}

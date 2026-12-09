import { I18nText } from '@/i18n/I18nText'
import { useI18n } from '@/i18n/I18nProvider'
import { countKey } from '@/i18n/locale'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Download, FileText, Loader2 } from 'lucide-react'
import {
  conversionRate,
  downloadCsv,
  earningsPerVisitor,
  formatCents,
  formatDay,
  formatMonth,
  formatUtcDay,
  getAllCommissions,
  PAYOUT_METHOD_LABEL,
  planLabel,
  toCsv,
  type AffiliateCommission,
  type AffiliateDashboard,
  type AffiliateMonth,
  type AffiliatePayout,
  type AffiliateReferral,
  type ReferralPlan,
  type AffiliateSource,
} from '@/lib/affiliate-program'
import { card, Pill, type PillTone } from './ui'

// The dashboard's results per sub ID and promotion code, its monthly statement, and its Referrals, Commissions and
// Payouts tabs, each downloadable as CSV.

type Tab = 'referrals' | 'commissions' | 'payouts'

const REFERRAL_STATUS: Record<
  AffiliateReferral['status'],
  { label: string; tone: PillTone }
> = {
  customer: { label: 'Customer', tone: 'green' },
  signed_up: { label: 'Signed up', tone: 'gray' },
  refunded: { label: 'Refunded', tone: 'yellow' },
  voided: { label: 'Voided', tone: 'red' },
}

const PLAN_STANDING: Record<ReferralPlan, { label: string; tone: string }> = {
  renewing: { label: 'Renews', tone: 'text-signal-green' },
  cancelling: { label: 'Cancels at period end', tone: 'text-signal-yellow' },
  ended: { label: 'Plan ended', tone: 'text-content-ash' },
  lifetime: { label: 'Lifetime license', tone: 'text-content-muted' },
}

function planStanding(row: AffiliateReferral) {
  if (!row.subscription) return null
  const standing = PLAN_STANDING[row.subscription]
  return row.subscription === 'renewing' && row.billing
    ? { ...standing, label: `Renews ${row.billing}` }
    : standing
}

export const KIND_LABEL: Record<AffiliateCommission['kind'], string> = {
  purchase: 'Purchase',
  renewal: 'Renewal',
  upgrade: 'Upgrade',
  reversal: 'Refund',
  chargeback: 'Chargeback',
  reinstatement: 'Dispute won',
  voided: 'Voided',
  adjustment: 'Adjustment',
}

function commissionStatus(
  entry: AffiliateCommission,
  locale: string
): {
  label: string
  tone: PillTone
} {
  if (
    entry.in_review &&
    (entry.status === 'pending' || entry.status === 'payable')
  )
    return { label: 'In review', tone: 'yellow' }
  switch (entry.status) {
    case 'pending':
      return {
        label: `Pending until ${formatDay(entry.available_at, locale)}`,
        tone: 'gray',
      }
    case 'payable':
      return { label: 'Payable', tone: 'green' }
    case 'processing':
      return { label: 'Processing', tone: 'blue' }
    case 'paid':
      return { label: 'Paid', tone: 'blue' }
    default:
      return {
        label: entry.kind === 'adjustment' ? 'Deducted' : 'Taken back',
        tone: 'yellow',
      }
  }
}

export const signed = (amount: number, locale = 'en') =>
  amount < 0
    ? `−${formatCents(-amount, { locale })}`
    : `+${formatCents(amount, { locale })}`
export const dollars = (amount: number) =>
  ((Number(amount) || 0) / 100).toFixed(2)
export const isoDay = (value: string) =>
  value ? new Date(value).toISOString().slice(0, 10) : ''

function exportReferrals(code: string, rows: AffiliateReferral[], suffix = '') {
  downloadCsv(
    `enconvo-affiliate-${code}-referrals${suffix}.csv`,
    toCsv(
      [
        'Customer',
        'Sub ID',
        'Promotion code',
        'Joined',
        'Signed up',
        'Plan',
        'Plan status',
        'Purchases',
        'Paid (USD)',
        'Commission (USD)',
        'Status',
        'Can earn until (UTC)',
        'Added by Enconvo',
      ],
      rows.map((row) => [
        row.customer,
        row.sub ?? '',
        row.promotion_code?.toUpperCase() ?? '',
        isoDay(row.joined_at),
        row.signed_up ? 'yes' : 'no',
        row.plan ?? '',
        planStanding(row)?.label ?? '',
        row.purchases,
        dollars(row.paid),
        dollars(row.commission),
        REFERRAL_STATUS[row.status].label,
        creditWindowLabel(row),
        row.added_by_enconvo ? 'yes' : 'no',
      ])
    )
  )
}

function exportCommissions(code: string, rows: AffiliateCommission[]) {
  downloadCsv(
    `enconvo-affiliate-${code}-commissions.csv`,
    toCsv(
      [
        'Date',
        'Kind',
        'Customer',
        'Sub ID',
        'Promotion code',
        'Plan',
        'Paid before tax (USD)',
        'Rate (%)',
        'Commission (USD)',
        'Status',
        'Payable from',
        'Note',
      ],
      rows.map((row) => {
        const adjustment = row.kind === 'adjustment'
        return [
          isoDay(row.earned_at),
          KIND_LABEL[row.kind] ?? row.kind,
          row.customer ?? '',
          row.sub ?? '',
          row.promotion_code?.toUpperCase() ?? '',
          row.plan ?? '',
          adjustment ? '' : dollars(row.base_amount),
          adjustment ? '' : row.rate,
          dollars(row.amount),
          row.in_review &&
          (row.status === 'pending' || row.status === 'payable')
            ? 'in_review'
            : row.status,
          isoDay(row.available_at),
          row.note ?? '',
        ]
      })
    )
  )
}

function exportPayouts(code: string, rows: AffiliatePayout[]) {
  downloadCsv(
    `enconvo-affiliate-${code}-payouts.csv`,
    toCsv(
      [
        'Paid',
        'Amount (USD)',
        'Method',
        'Reference',
        'Status',
        'Cancelled',
        'Cancel reason',
      ],
      rows.map((row) => [
        isoDay(row.paid_at),
        dollars(row.amount),
        PAYOUT_METHOD_LABEL[row.method] ?? row.method,
        row.reference ?? '',
        row.cancelled_at ? 'cancelled' : 'sent',
        row.cancelled_at ? isoDay(row.cancelled_at) : '',
        row.cancel_reason ?? '',
      ])
    )
  )
}

function exportSources(code: string, rows: AffiliateSource[]) {
  downloadCsv(
    `enconvo-affiliate-${code}-sub-ids.csv`,
    toCsv(
      [
        'Sub ID',
        'Promotion code',
        'Visitors',
        'Downloaded the app',
        'Signed up',
        'Customers',
        'Visitor to customer',
        'Per visitor (USD)',
        'Paid (USD)',
        'Commission (USD)',
      ],
      rows.map((row) => [
        row.sub ?? '',
        row.promotion_code?.toUpperCase() ?? '',
        row.visitors,
        row.promotion_code ? '' : row.downloads ?? 0,
        row.signups,
        row.customers,
        row.promotion_code
          ? ''
          : conversionRate(row.visitors, row.customers) ?? '',
        row.promotion_code || !(row.visitors > 0)
          ? ''
          : (Math.max(0, row.commission) / row.visitors / 100).toFixed(4),
        dollars(row.paid),
        dollars(row.commission),
      ])
    )
  )
}

function exportMonths(code: string, rows: AffiliateMonth[]) {
  downloadCsv(
    `enconvo-affiliate-${code}-monthly.csv`,
    toCsv(
      [
        'Month (UTC)',
        'Visitors',
        'Purchases',
        'Earned (USD)',
        'Taken back (USD)',
        'Net (USD)',
        'Paid out (USD)',
      ],
      rows.map((row) => [
        row.month,
        row.visitors,
        row.purchases,
        dollars(row.earned),
        dollars(row.taken_back),
        dollars(row.net),
        dollars(row.paid),
      ])
    )
  )
}

const th =
  'whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.08em] text-content-muted'
const td = 'whitespace-nowrap px-4 py-3 text-sm text-content-body'
const num = 'text-right tabular-nums'

function Empty({ children }: { children: string }) {
  return (
    <p className="px-4 py-12 text-center text-sm text-content-muted">
      {children}
    </p>
  )
}

/** The sub ID the customer came through, or the promotion code they used instead of the link. */
function SourceTag({
  sub,
  promotionCode,
}: {
  sub: string | null
  promotionCode: string | null
}) {
  const { t, locale } = useI18n()

  const label =
    sub ?? (promotionCode ? `code ${promotionCode.toUpperCase()}` : null)
  return label ? (
    <span className="ml-2 rounded bg-[#1B1E20] px-1.5 py-0.5 text-xs text-content-muted">
      {t(label)}
    </span>
  ) : null
}

function sourceLabel(row: AffiliateSource): string {
  if (row.sub) return row.sub
  if (row.promotion_code) return `Code ${row.promotion_code.toUpperCase()}`
  return 'No sub ID'
}

// The sub ID table has the most columns; narrower padding keeps the commission in view on a laptop.
const sth = th.replace('px-4', 'px-3')
const std = td.replace('px-4', 'px-3')

const downloadButton =
  'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-content-muted transition-colors hover:text-content disabled:opacity-40 disabled:hover:text-content-muted'

/** Results per sub ID and promotion code, the most commission first; until the Affiliate uses either, how to start. */
export function AffiliateSources({ data }: { data: AffiliateDashboard }) {
  const { t, locale } = useI18n()

  const sources = data.sources ?? []
  const code = data.affiliate?.code ?? 'affiliate'
  const byCode = sources.some((row) => row.promotion_code !== null)
  if (!byCode && !sources.some((row) => row.sub !== null)) {
    return (
      <section className={`${card} px-6 py-5`}>
        <h2 className="text-lg font-semibold text-content">
          {t('Results by sub ID')}
        </h2>
        <p className="mt-1 text-sm leading-6 text-content-muted">
          {t(
            "Add a sub ID in the link builder above, for example one per video, post or newsletter, and each one's visitors, customers and commission show up here."
          )}
        </p>
      </section>
    )
  }
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5">
        <h2 className="text-lg font-semibold text-content">
          {byCode ? t('Results by sub ID and code') : t('Results by sub ID')}
        </h2>
        <button
          type="button"
          onClick={() => exportSources(code, sources)}
          className={downloadButton}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {t('Download CSV')}
        </button>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[800px]">
          <thead className="border-y border-hairline">
            <tr>
              <th className={`${sth} pl-6`}>
                {byCode ? t('Source') : t('Sub ID')}
              </th>
              <th className={`${sth} ${num}`}>{t('Visitors')}</th>
              <th
                className={`${sth} ${num}`}
                title={t('Visitors who clicked to download the app')}
              >
                {t('Downloaded')}
              </th>
              <th className={`${sth} ${num}`}>{t('Signed up')}</th>
              <th className={`${sth} ${num}`}>{t('Customers')}</th>
              <th className={`${sth} ${num}`}>{t('Visitor → customer')}</th>
              <th
                className={`${sth} ${num}`}
                title={t('Commission per visitor (EPC)')}
              >
                {t('Per visitor')}
              </th>
              <th className={`${sth} ${num}`}>{t('Paid')}</th>
              <th className={`${sth} ${num} pr-6`}>{t('Your commission')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {sources.map((row) => (
              <tr key={`${row.sub ?? ''}|${row.promotion_code ?? ''}`}>
                <td
                  className={`${std} pl-6 ${
                    row.sub || row.promotion_code
                      ? 'font-mono text-content'
                      : 'text-content-muted'
                  }`}
                >
                  {t(sourceLabel(row))}
                </td>
                <td className={`${std} ${num}`}>
                  {row.visitors.toLocaleString(locale)}
                </td>
                <td className={`${std} ${num}`}>
                  {row.promotion_code
                    ? '—'
                    : (row.downloads ?? 0).toLocaleString(locale)}
                </td>
                <td className={`${std} ${num}`}>
                  {row.signups.toLocaleString(locale)}
                </td>
                <td className={`${std} ${num}`}>
                  {row.customers.toLocaleString(locale)}
                </td>
                <td className={`${std} ${num}`}>
                  {(!row.promotion_code &&
                    conversionRate(row.visitors, row.customers)) ||
                    '—'}
                </td>
                <td className={`${std} ${num}`}>
                  {(!row.promotion_code &&
                    earningsPerVisitor(row.visitors, row.commission, locale)) ||
                    '—'}
                </td>
                <td className={`${std} ${num}`}>
                  {formatCents(row.paid, { ...{}, locale })}
                </td>
                <td className={`${std} ${num} pr-6 font-medium text-content`}>
                  {formatCents(row.commission, { ...{}, locale })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-6 pb-5 pt-3 text-xs leading-5 text-content-ash">
        <I18nText
          source={
            '{p0} Each customer counts under the sub ID of the link they bought through{p1}. Downloaded counts the visitors who clicked to download the app. Paid and commission are after refunds; per visitor is the commission divided by visitors.'
          }
          values={{
            p0: data.sources_truncated
              ? t('Showing the top {p0} sub IDs. ', { p0: sources.length })
              : '',
            p1: byCode
              ? t(
                  ', or under your code when they entered it at checkout without the link'
                )
              : '',
          }}
        />
      </p>
    </section>
  )
}

/** A signed correction: what was taken back shows as a minus, a dispute won that outweighs it as a plus. */
function takenBack(amount: number, locale: string): string {
  if (amount === 0) return formatCents(0, { locale })
  return amount < 0
    ? `+${formatCents(-amount, { locale })}`
    : formatCents(-amount, { locale })
}

export function AffiliateMonths({ data }: { data: AffiliateDashboard }) {
  const { t, locale } = useI18n()

  const months = data.months ?? []
  const code = data.affiliate?.code ?? 'affiliate'
  const active = months.some(
    (m) => m.visitors || m.purchases || m.earned || m.taken_back || m.paid
  )
  if (!active) {
    return (
      <section className={`${card} px-6 py-5`}>
        <h2 className="text-lg font-semibold text-content">
          {t('Earnings by month')}
        </h2>
        <p className="mt-1 text-sm leading-6 text-content-muted">
          {t(
            "Your monthly statement starts with your link's first visit: visitors, purchases, what you earned and what we paid out, month by month."
          )}
        </p>
      </section>
    )
  }
  const total = months.reduce(
    (sum, m) => ({
      visitors: sum.visitors + m.visitors,
      purchases: sum.purchases + m.purchases,
      earned: sum.earned + m.earned,
      taken_back: sum.taken_back + m.taken_back,
      net: sum.net + m.net,
      paid: sum.paid + m.paid,
    }),
    { visitors: 0, purchases: 0, earned: 0, taken_back: 0, net: 0, paid: 0 }
  )
  const tfoot = 'whitespace-nowrap px-4 py-3 text-sm font-medium text-content'
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5">
        <h2 className="text-lg font-semibold text-content">
          {t('Earnings by month')}
        </h2>
        <div className="flex flex-wrap items-center gap-1">
          <Link
            href={`/affiliate/statements/${new Date().getUTCFullYear()}`}
            className={downloadButton}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            {t('Year statements')}
          </Link>
          <button
            type="button"
            onClick={() => exportMonths(code, months)}
            className={downloadButton}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {t('Download CSV')}
          </button>
        </div>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="border-y border-hairline">
            <tr>
              <th className={`${th} pl-6`}>{t('Month')}</th>
              <th className={`${th} ${num}`}>{t('Visitors')}</th>
              <th className={`${th} ${num}`}>{t('Purchases')}</th>
              <th className={`${th} ${num}`}>{t('Earned')}</th>
              <th className={`${th} ${num}`}>{t('Taken back')}</th>
              <th className={`${th} ${num}`}>{t('Net')}</th>
              <th className={`${th} ${num} pr-6`}>{t('Paid out')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {months.map((m, index) => (
              <tr key={m.month}>
                <td className={`${td} pl-6 text-content`}>
                  {formatMonth(m.month, locale)}
                  {index === 0 && (
                    <span className="ml-2 text-xs text-content-muted">
                      {t('so far')}
                    </span>
                  )}
                </td>
                <td className={`${td} ${num}`}>
                  {m.visitors.toLocaleString(locale)}
                </td>
                <td className={`${td} ${num}`}>
                  {m.purchases.toLocaleString(locale)}
                </td>
                <td className={`${td} ${num}`}>
                  {formatCents(m.earned, { ...{}, locale })}
                </td>
                <td
                  className={`${td} ${num} ${
                    m.taken_back > 0 ? 'text-signal-red' : ''
                  }`}
                >
                  {takenBack(m.taken_back, locale)}
                </td>
                <td className={`${td} ${num} font-medium text-content`}>
                  {formatCents(m.net, { ...{}, locale })}
                </td>
                <td className={`${td} ${num} pr-6`}>
                  {m.paid ? formatCents(m.paid, { ...{}, locale }) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
          {months.length > 1 && (
            <tfoot className="border-t border-hairline">
              <tr>
                <td className={`${tfoot} pl-6`}>
                  {t(
                    countKey(locale, months.length, {
                      one: '{p0} month',
                      few: '{p0} months (2–4)',
                      other: '{p0} months',
                    }),
                    { p0: months.length }
                  )}
                </td>
                <td className={`${tfoot} ${num}`}>
                  {total.visitors.toLocaleString(locale)}
                </td>
                <td className={`${tfoot} ${num}`}>
                  {total.purchases.toLocaleString(locale)}
                </td>
                <td className={`${tfoot} ${num}`}>
                  {formatCents(total.earned, { ...{}, locale })}
                </td>
                <td className={`${tfoot} ${num}`}>
                  {takenBack(total.taken_back, locale)}
                </td>
                <td className={`${tfoot} ${num}`}>
                  {formatCents(total.net, { ...{}, locale })}
                </td>
                <td className={`${tfoot} ${num} pr-6`}>
                  {formatCents(total.paid, { ...{}, locale })}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="px-6 pb-5 pt-3 text-xs leading-5 text-content-ash">
        {t(
          "Months are in UTC. A commission counts in the month of the payment, and a refund, dispute, voided referral or adjustment in the month it happened, so a month's net can be negative. Purchases count every checkout, a customer's later ones included; renewals and bonuses add to earned."
        )}
      </p>
    </section>
  )
}

function PlanStanding({ row }: { row: AffiliateReferral }) {
  const { t, locale } = useI18n()

  const standing = planStanding(row)
  if (!standing) return null
  return (
    <span
      className={`mt-0.5 flex items-center gap-1.5 text-xs ${standing.tone}`}
    >
      <span
        className="h-1.5 w-1.5 flex-none rounded-full bg-current"
        aria-hidden="true"
      />
      {t(standing.label)}
    </span>
  )
}

function CreditWindow({ row }: { row: AffiliateReferral }) {
  const { t, locale } = useI18n()

  if (row.status !== 'signed_up' || !row.credit_window) return null
  return row.credit_window === 'open' && row.credit_until ? (
    <span
      className="mt-1 block text-xs text-content-muted"
      title={t(
        "A purchase by the end of this day (UTC) earns you commission, unless they come through another Affiliate's link first."
      )}
    >
      <I18nText
        source={'Can earn until {p0}'}
        values={{ p0: formatUtcDay(row.credit_until, locale) }}
      />
    </span>
  ) : (
    <span
      className="mt-1 block text-xs text-content-ash"
      title={t(
        'More than 90 days have passed since they last came through your link, or they came through another link since.'
      )}
    >
      {t('Window ended')}
    </span>
  )
}

/** A customer Enconvo credited to the Affiliate by hand, since no link or promotion code did. */
function AddedByEnconvo({ row }: { row: AffiliateReferral }) {
  const { t, locale } = useI18n()

  if (!row.added_by_enconvo) return null
  return (
    <span
      className="mt-1 block font-sans text-xs text-content-muted"
      title={t(
        "Enconvo credited this customer's subscription to you by hand. Its payments from that day on earn you commission."
      )}
    >
      {t('Added by Enconvo')}
    </span>
  )
}

type ReferralFilter =
  | 'all'
  | 'customers'
  | 'renewing'
  | 'open'
  | 'signed_up'
  | 'lost'

// Narrower views of the Referrals tab, like the lead and customer states other affiliate dashboards filter by.
const REFERRAL_FILTERS: {
  key: ReferralFilter
  label: string
  match: (row: AffiliateReferral) => boolean
}[] = [
  { key: 'all', label: 'All', match: () => true },
  {
    key: 'customers',
    label: 'Customers',
    match: (row) => row.status === 'customer',
  },
  {
    key: 'renewing',
    label: 'Renewing',
    match: (row) => row.subscription === 'renewing',
  },
  {
    key: 'open',
    label: 'Can still earn',
    match: (row) => row.status === 'signed_up' && row.credit_window === 'open',
  },
  {
    key: 'signed_up',
    label: 'Signed up',
    match: (row) => row.status === 'signed_up',
  },
  {
    key: 'lost',
    label: 'Refunded or voided',
    match: (row) => row.status === 'refunded' || row.status === 'voided',
  },
]

/** Where a referral came from, as a filter value: its sub ID, the promotion code it used, Enconvo, or the plain link. */
function referralSource(row: AffiliateReferral): {
  value: string
  label: string
} {
  if (row.sub) return { value: `sub:${row.sub}`, label: row.sub }
  if (row.promotion_code)
    return {
      value: `code:${row.promotion_code.toLowerCase()}`,
      label: `Code ${row.promotion_code.toUpperCase()}`,
    }
  if (row.added_by_enconvo)
    return { value: 'enconvo', label: 'Added by Enconvo' }
  return { value: 'link', label: 'Link without a sub ID' }
}

const fileSlug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const creditWindowLabel = (row: AffiliateReferral) =>
  row.status !== 'signed_up' || !row.credit_window
    ? ''
    : row.credit_window === 'open'
    ? row.credit_until ?? ''
    : 'ended'

const openWindowsNote = (count: number, locale: string) =>
  count > 0
    ? `${
        count === 1
          ? 'One sign-up'
          : `${count.toLocaleString(locale)} sign-ups`
      } can still earn you commission if they buy by the day shown, unless they come through another Affiliate's link first. `
    : ''

const renewingNote = (count: number, recurring: number, locale: string) =>
  count > 0
    ? `${
        count === 1
          ? 'One customer has a Cloud plan that renews'
          : `${count.toLocaleString(
              locale
            )} customers have a Cloud plan that renews`
      }${
        recurring > 0
          ? `, about ${formatCents(recurring, {
              locale,
            })} a month in commission going by their latest payments`
          : ''
      }; each renewal of a plan bought through you earns commission. `
    : ''

export function AffiliateTables({
  data,
  accessToken,
}: {
  data: AffiliateDashboard
  accessToken: string
}) {
  const { t, locale } = useI18n()

  const [tab, setTab] = useState<Tab>('referrals')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [filter, setFilter] = useState<ReferralFilter>('all')
  const [source, setSource] = useState('')
  const code = data.affiliate?.code ?? 'affiliate'
  const referrals = data.referrals ?? []
  const commissions = data.commissions ?? []
  // Codex R3 #9: merge active reservations (`processing_payouts`) ahead of completed/cancelled `payouts`.
  const payouts = [...(data.processing_payouts ?? []), ...(data.payouts ?? [])]
  const counts: Record<Tab, number> = {
    referrals: referrals.length,
    commissions: commissions.length,
    payouts: payouts.length,
  }
  const labels: Record<Tab, string> = {
    referrals: 'Referrals',
    commissions: 'Commissions',
    payouts: 'Payouts',
  }

  const sources = new Map<string, { label: string; count: number }>()
  for (const row of referrals) {
    const { value, label } = referralSource(row)
    sources.set(value, { label, count: (sources.get(value)?.count ?? 0) + 1 })
  }
  const sourceOptions = Array.from(sources).sort(
    (a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label)
  )
  const fromSource =
    source && sources.has(source)
      ? referrals.filter((row) => referralSource(row).value === source)
      : referrals
  const statusFilter =
    REFERRAL_FILTERS.find((entry) => entry.key === filter) ??
    REFERRAL_FILTERS[0]
  const visible = fromSource.filter(statusFilter.match)
  // A view is offered only when it narrows the list; the one in use stays so it can be switched back.
  const chips = REFERRAL_FILTERS.map((entry) => ({
    ...entry,
    count: fromSource.filter(entry.match).length,
  })).filter(
    (entry) =>
      entry.key === 'all' ||
      entry.key === filter ||
      (entry.count > 0 && entry.count < fromSource.length)
  )
  const filtered = visible.length !== referrals.length
  const showFilters = chips.length > 1 || sourceOptions.length > 1
  const clearFilters = () => {
    setFilter('all')
    setSource('')
  }
  const referralsSuffix = [
    filter !== 'all' ? filter : '',
    source && sources.has(source) ? source.replace(/^(sub|code):/, '') : '',
  ]
    .map(fileSlug)
    .filter(Boolean)
    .map((part) => `-${part}`)
    .join('')
  const exportCount = tab === 'referrals' ? visible.length : counts[tab]

  const download = async () => {
    setExportError(null)
    if (tab === 'referrals') exportReferrals(code, visible, referralsSuffix)
    else if (tab === 'payouts') exportPayouts(code, payouts)
    else if (!data.commissions_truncated) exportCommissions(code, commissions)
    else {
      // The tab lists only the newest entries; the CSV is for bookkeeping, so it holds them all.
      setExporting(true)
      const result = await getAllCommissions(accessToken)
      setExporting(false)
      if (result.ok) exportCommissions(code, result.data)
      else setExportError(`We couldn't prepare the CSV. ${result.message}`)
    }
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={t('Affiliate records')}
          className="flex w-full rounded-xl border border-hairline bg-surface-card p-1 sm:inline-flex sm:w-auto"
        >
          {(Object.keys(labels) as Tab[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => {
                setTab(key)
                setExportError(null)
              }}
              className={`flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-sm font-medium transition-colors sm:flex-none sm:px-4 ${
                tab === key
                  ? 'bg-[#1B1E20] text-content'
                  : 'text-content-muted hover:text-content'
              }`}
            >
              {t(labels[key])}
              <span className="ml-1.5 text-xs text-content-ash sm:ml-2">
                {counts[key]}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          {exportError && (
            <span role="alert" className="text-xs leading-5 text-signal-red">
              {t(exportError)}
            </span>
          )}
          <button
            type="button"
            onClick={() => void download()}
            disabled={exportCount === 0 || exporting}
            className={downloadButton}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            {exporting ? t('Preparing CSV…') : t('Download CSV')}
          </button>
        </div>
      </div>

      {tab === 'referrals' && showFilters && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div
            role="radiogroup"
            aria-label={t('Show referrals')}
            className="flex flex-wrap gap-2"
          >
            {chips.map((entry) => (
              <button
                key={entry.key}
                type="button"
                role="radio"
                aria-checked={filter === entry.key}
                onClick={() => setFilter(entry.key)}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                  filter === entry.key
                    ? 'border-content bg-content text-canvas'
                    : 'border-hairline text-content-muted hover:text-content'
                }`}
              >
                {t(entry.label)}
                <span
                  className={`tabular-nums ${
                    filter === entry.key ? 'text-canvas/70' : 'text-content-ash'
                  }`}
                >
                  {entry.count.toLocaleString(locale)}
                </span>
              </button>
            ))}
          </div>
          {sourceOptions.length > 1 && (
            <label className="flex w-full items-center gap-2 sm:w-auto">
              <span className="flex-none text-xs text-content-muted">
                {t('Source')}
              </span>
              <select
                value={source && sources.has(source) ? source : ''}
                onChange={(e) => setSource(e.target.value)}
                className="h-9 w-full min-w-0 rounded-lg border border-[#2C3033] bg-[#0B0C0D] px-3 text-sm text-content focus:border-signal-green focus:outline-none sm:w-56"
              >
                <option value="">{t('All sources')}</option>
                {sourceOptions.map(([value, option]) => (
                  <option key={value} value={value}>
                    {t(option.label)} ({option.count.toLocaleString(locale)})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      <div className={`mt-4 overflow-x-auto ${card}`} role="tabpanel">
        {tab === 'referrals' &&
          (referrals.length === 0 ? (
            <Empty>
              {t(
                'No referrals yet. People who sign up or buy after opening your link appear here.'
              )}
            </Empty>
          ) : visible.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-content-muted">
              {t('No referrals match this view.')}{' '}
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-signal-blue hover:underline"
              >
                {t('Show all referrals')}
              </button>
            </p>
          ) : (
            <table className="w-full min-w-[720px]">
              <thead className="border-b border-hairline">
                <tr>
                  <th className={th}>{t('Customer')}</th>
                  <th className={th}>{t('Joined')}</th>
                  <th className={th}>{t('Plan')}</th>
                  <th className={`${th} ${num}`}>{t('Paid')}</th>
                  <th className={`${th} ${num}`}>{t('Your commission')}</th>
                  <th className={th}>{t('Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {visible.map((row, index) => (
                  <tr key={`${row.customer}-${row.joined_at}-${index}`}>
                    <td className={`${td} font-mono text-content`}>
                      {row.customer}
                      <SourceTag
                        sub={row.sub}
                        promotionCode={row.promotion_code ?? null}
                      />
                      <AddedByEnconvo row={row} />
                    </td>
                    <td className={td}>{formatDay(row.joined_at, locale)}</td>
                    <td className={td}>
                      {t(planLabel(row.plan))}
                      <PlanStanding row={row} />
                    </td>
                    <td className={`${td} ${num}`}>
                      {formatCents(row.paid, { ...{}, locale })}
                    </td>
                    <td className={`${td} ${num} font-medium text-content`}>
                      {formatCents(row.commission, { ...{}, locale })}
                    </td>
                    <td className={td}>
                      <Pill tone={REFERRAL_STATUS[row.status].tone}>
                        {t(REFERRAL_STATUS[row.status].label)}
                      </Pill>
                      <CreditWindow row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}

        {tab === 'commissions' &&
          (commissions.length === 0 ? (
            <Empty>
              {t(
                'No commissions yet. Each payment by someone you referred adds one here.'
              )}
            </Empty>
          ) : (
            <table className="w-full min-w-[760px]">
              <thead className="border-b border-hairline">
                <tr>
                  <th className={th}>{t('Date')}</th>
                  <th className={th}>{t('Customer')}</th>
                  <th className={th}>{t('Kind')}</th>
                  <th className={`${th} ${num}`}>{t('Paid before tax')}</th>
                  <th className={`${th} ${num}`}>{t('Commission')}</th>
                  <th className={th}>{t('Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {commissions.map((row) => {
                  const status = commissionStatus(row, locale)
                  const adjustment = row.kind === 'adjustment'
                  return (
                    <tr key={row.id}>
                      <td className={td}>{formatDay(row.earned_at, locale)}</td>
                      {adjustment ? (
                        <td className="min-w-[200px] max-w-[320px] break-words px-4 py-3 text-sm text-content">
                          {row.note || '—'}
                        </td>
                      ) : (
                        <td className={`${td} font-mono text-content`}>
                          {row.customer}
                          <SourceTag
                            sub={row.sub}
                            promotionCode={row.promotion_code ?? null}
                          />
                        </td>
                      )}
                      <td className={td}>
                        {KIND_LABEL[row.kind] ?? row.kind}
                        {row.plan && (
                          <span className="text-content-ash">
                            {' '}
                            · {t(planLabel(row.plan))}
                          </span>
                        )}
                      </td>
                      <td className={`${td} ${num}`}>
                        {adjustment
                          ? '—'
                          : formatCents(Math.abs(row.base_amount), {
                              ...{},
                              locale,
                            })}
                      </td>
                      <td
                        className={`${td} ${num} font-medium ${
                          row.amount < 0
                            ? 'text-signal-yellow'
                            : 'text-signal-green'
                        }`}
                      >
                        {signed(row.amount, locale)}
                        {!adjustment && (
                          <span className="ml-1 text-xs font-normal text-content-ash">
                            {row.rate}%
                          </span>
                        )}
                      </td>
                      <td className={td}>
                        <Pill tone={status.tone}>{t(status.label)}</Pill>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ))}

        {tab === 'payouts' &&
          (payouts.length === 0 ? (
            <Empty>
              {t(
                'No payouts yet. We pay early each month once your payable balance reaches the minimum.'
              )}
            </Empty>
          ) : (
            <table className="w-full min-w-[560px]">
              <thead className="border-b border-hairline">
                <tr>
                  <th className={th}>{t('Paid')}</th>
                  <th className={`${th} ${num}`}>{t('Amount')}</th>
                  <th className={th}>{t('Method')}</th>
                  <th className={th}>{t('Reference')}</th>
                  <th className={th}>
                    <span className="sr-only">{t('Statement')}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {payouts.map((row) => {
                  const isProcessing =
                    row.status === 'processing' || !row.paid_at
                  return (
                    <tr key={row.id}>
                      <td className={td}>
                        {isProcessing ? (
                          <div>
                            <Pill tone="blue">{t('Processing')}</Pill>
                            {row.reserved_at && (
                              <span className="mt-1 block text-xs text-content-muted">
                                {formatDay(row.reserved_at, locale)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <>
                            {formatDay(row.paid_at, locale)}
                            {row.cancelled_at && (
                              <span className="mt-1 block whitespace-normal">
                                <Pill tone="yellow">
                                  {t('Cancelled ')}
                                  {formatDay(row.cancelled_at, locale)}
                                </Pill>
                              </span>
                            )}
                          </>
                        )}
                      </td>
                      <td
                        className={`${td} ${num} font-medium ${
                          row.cancelled_at
                            ? 'text-content-muted'
                            : 'text-content'
                        }`}
                      >
                        {row.cancelled_at ? (
                          <s>
                            <span className="sr-only">{t('Cancelled, ')}</span>
                            {formatCents(row.amount, { ...{}, locale })}
                          </s>
                        ) : (
                          formatCents(row.amount, { ...{}, locale })
                        )}
                      </td>
                      <td className={td}>
                        {PAYOUT_METHOD_LABEL[row.method] ?? row.method}
                        {row.cancel_reason && (
                          <span className="mt-1 block min-w-[200px] max-w-[260px] whitespace-normal text-xs leading-5 text-content-muted">
                            {row.cancel_reason}
                          </span>
                        )}
                      </td>
                      <td className={`${td} font-mono`}>
                        {row.reference || '—'}
                      </td>
                      <td className={`${td} text-right`}>
                        {isProcessing ? (
                          <span className="text-xs text-content-ash">—</span>
                        ) : (
                          <Link
                            href={`/affiliate/payouts/${encodeURIComponent(
                              row.id
                            )}`}
                            className="inline-flex items-center gap-1 font-medium text-signal-blue hover:underline"
                          >
                            {t('Statement')}
                            <ChevronRight
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </Link>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ))}
      </div>

      <p className="mt-3 text-xs leading-5 text-content-ash">
        {tab === 'referrals' &&
          (filtered
            ? `Showing ${visible.length.toLocaleString(locale)} of ${
                data.referrals_truncated ? 'the newest ' : ''
              }${referrals.length.toLocaleString(
                locale
              )} referrals; the CSV holds the ones shown. `
            : data.referrals_truncated
            ? `Showing the newest ${referrals.length.toLocaleString(
                locale
              )} referrals. `
            : '') +
            renewingNote(
              data.totals?.renewing ?? 0,
              data.totals?.recurring ?? 0,
              locale
            ) +
            openWindowsNote(data.totals?.open_windows ?? 0, locale) +
            "Emails are masked to protect your referrals' privacy. Sign-ups show up even before they buy."}
        {tab === 'commissions' &&
          (data.commissions_truncated
            ? `Showing the newest ${commissions.length} entries; the CSV includes all of them. `
            : '') +
            'Commissions are calculated on what the customer paid after discounts and before tax.'}
        {tab === 'payouts' &&
          'The reference is the PayPal or Wise transaction we noted for each transfer. Each statement lists the commissions a payout covered and can be printed or saved as a PDF.' +
            (payouts.some((row) => row.cancelled_at)
              ? ' A cancelled payout never reached you: the commissions it covered went back to your balance, and a later payout sends them.'
              : '')}
      </p>
    </section>
  )
}

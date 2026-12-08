import { I18nText } from '@/i18n/I18nText'
import { countKey, localizePath } from '@/i18n/locale'
import { useI18n } from '@/i18n/I18nProvider'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Gift } from 'lucide-react'
import { primaryButton, secondaryButton } from '@/components/landing-styles'
import {
  formatCents,
  SUPPORT_EMAIL,
  type ProgramTerms,
} from '@/lib/affiliate-program'
import { card, fieldLabel } from './ui'
import { lifetimePrices } from '@/lib/lifetime-pricing'
import { INVITER_TERMS } from '@/lib/invite'

// The marketing half of /affiliate: what the program pays, how it works and the FAQ.
// Every number comes from the Worker's program terms; the example uses real list prices.

const PLUS_CLOUD_MONTHLY = 1000

export function AffiliateHero({
  terms,
  renderedAt = 0,
}: {
  terms: ProgramTerms
  renderedAt?: number
}) {
  const { t, locale } = useI18n()
  const [now, setNow] = useState(renderedAt)
  useEffect(() => setNow(Date.now()), [])
  const premiumLicense = lifetimePrices(now).premium.cents

  const share = (amount: number) =>
    Math.round((amount * terms.commission_rate) / 100)
  const example = [
    {
      what: t('A reader buys a Premium license for {p0}', {
        p0: formatCents(premiumLicense, { ...{ cents: false }, locale }),
      }),
      earn: share(premiumLicense),
    },
    {
      what: t('Another subscribes to Plus Cloud at {p0}/month', {
        p0: formatCents(PLUS_CLOUD_MONTHLY, { ...{ cents: false }, locale }),
      }),
      earn: share(PLUS_CLOUD_MONTHLY),
    },
    {
      what: t('Their next 11 monthly renewals'),
      earn: share(PLUS_CLOUD_MONTHLY) * 11,
    },
  ]
  const total = example.reduce((sum, row) => sum + row.earn, 0)

  return (
    <header className="grid gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:gap-16">
      <div>
        <span className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface-card px-3 py-1 text-xs font-medium text-content-body">
          <Gift className="h-3.5 w-3.5 text-signal-green" aria-hidden="true" />
          {t('Enconvo Affiliate program')}
        </span>
        <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-tight text-content sm:text-5xl sm:leading-[1.1]">
          <I18nText
            source={'Earn {p0}% recurring commission with Enconvo'}
            values={{ p0: terms.commission_rate }}
          />
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-8 text-content-body">
          <I18nText
            source={
              'Recommend Enconvo, the native AI assistant and agent for Mac and desktop. Earn {p0}% of every payment from customers you refer, including lifetime licenses and ongoing Cloud plan renewals.'
            }
            values={{ p0: terms.commission_rate }}
          />
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a href="#apply" className={primaryButton}>
            {t('Apply now')}
          </a>
          <a href="#terms" className={secondaryButton}>
            {t('How payouts work')}
          </a>
        </div>
        <p className="mt-5 max-w-xl text-sm leading-6 text-content-muted">
          {t(
            'Already use Enconvo? Your account has a link to share in Settings > Account > Affiliate. Without applying, it earns {p0}% of a friend\'s first payment in Cloud points; approved Affiliates earn cash.',
            { p0: INVITER_TERMS.ratePercent }
          )}
        </p>
      </div>

      <div className={`${card} p-6`}>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-content-muted">
          {t('Example')}
        </p>
        <dl className="mt-4 divide-y divide-hairline text-sm">
          {example.map((row) => (
            <div
              key={row.what}
              className="flex items-baseline justify-between gap-4 py-3"
            >
              <dt className="text-content-body">{row.what}</dt>
              <dd className="flex-none font-semibold text-signal-green">
                +{formatCents(row.earn, { ...{}, locale })}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-hairline-strong pt-4">
          <span className="text-sm text-content-muted">
            {t('Your first year from these two')}
          </span>
          <span className="text-2xl font-semibold text-content">
            {formatCents(total, { ...{}, locale })}
          </span>
        </div>
        <p className="mt-4 text-xs leading-5 text-content-ash">
          <I18nText
            source={
              'List prices before tax. With a discount, you earn {p0}% of what the customer actually paid.'
            }
            values={{ p0: terms.commission_rate }}
          />
        </p>
      </div>
    </header>
  )
}

export function TermsCards({ terms }: { terms: ProgramTerms }) {
  const { t, locale } = useI18n()

  const minimum = formatCents(terms.minimum_payout, {
    ...{ cents: false },
    locale,
  })
  const items = [
    {
      big: `${terms.commission_rate}%`,
      title: 'Of every payment',
      body: t(
        'What the customer paid after discounts, before tax. Renewals and upgrades too.'
      ),
    },
    {
      big: t(
        countKey(locale, terms.cookie_days, {
          one: '{p0} day',
          few: '{p0} days (2–4)',
          other: '{p0} days',
        }),
        { p0: terms.cookie_days }
      ),
      title: 'To make up their mind',
      body: t(
        'Someone who opens your link and buys within {p0} days is yours. If they open another link before buying, the last one they opened wins.',
        { p0: terms.cookie_days }
      ),
    },
    {
      big: t(
        countKey(locale, terms.hold_days, {
          one: '{p0} day',
          few: '{p0} days (2–4)',
          other: '{p0} days',
        }),
        { p0: terms.hold_days }
      ),
      title: 'Hold on lifetime licenses',
      body: t(
        'Subscription commissions are payable at once. Lifetime license commissions wait out the {p0}-day refund window. Refunds take a commission back.',
        { p0: terms.hold_days }
      ),
    },
    {
      big: t('Monthly'),
      title: 'PayPal or Wise',
      body: t(
        'Paid in USD on the 1st of each month once your payable balance reaches {p0}. Smaller balances carry over.',
        { p0: minimum }
      ),
    },
  ]
  return (
    <section
      id="terms"
      className="grid scroll-mt-28 gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {items.map((item) => (
        <div key={item.title} className={`${card} p-6`}>
          <div className="text-3xl font-semibold text-content">{item.big}</div>
          <div className="mt-2 font-medium text-content">{t(item.title)}</div>
          <p className="mt-2 text-sm leading-6 text-content-muted">
            {item.body}
          </p>
        </div>
      ))}
    </section>
  )
}

// Lifetime licenses only; prices follow the same schedule as the pricing page.
const CALCULATOR_PLANS = [
  { key: 'standard', label: 'Standard', unit: 'once' },
  { key: 'premium', label: 'Premium', unit: 'once' },
  { key: 'teams', label: 'Teams', unit: 'once · 5 seats' },
] as const
type CalculatorPlan = (typeof CALCULATOR_PLANS)[number]['key']

/**
 * Monthly and first-year commission from new lifetime license purchases each month.
 */
export function EarningsCalculator({
  terms,
  renderedAt = 0,
}: {
  terms: ProgramTerms
  renderedAt?: number
}) {
  const { t, locale } = useI18n()

  const [now, setNow] = useState(renderedAt)
  useEffect(() => setNow(Date.now()), [])
  const prices = lifetimePrices(now)
  const [planKey, setPlanKey] = useState<CalculatorPlan>('premium')
  const [customers, setCustomers] = useState(5)
  const perPayment = Math.round(
    (prices[planKey].cents * terms.commission_rate) / 100
  )
  const monthly = perPayment * customers
  const firstYear = monthly * 12
  const money = (amount: number) =>
    formatCents(amount, { ...{ cents: false }, locale })

  return (
    <section id="earnings" className="scroll-mt-28">
      <h2 className="text-2xl font-semibold text-content">
        {t('Estimate your affiliate earnings')}
      </h2>
      <p className="mt-2 max-w-2xl text-[15px] leading-7 text-content-muted">
        {t(
          'Pick what your audience buys and how many of them buy through your link each month.'
        )}
      </p>
      <div
        className={`mt-6 grid gap-8 ${card} p-6 lg:grid-cols-2 lg:gap-12 lg:p-8`}
      >
        <div className="space-y-6">
          <div>
            <span className={fieldLabel} id="calculator-plan">
              {t('Lifetime license')}
            </span>
            <div
              role="radiogroup"
              aria-labelledby="calculator-plan"
              className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-[#0B0C0D] p-1"
            >
              {CALCULATOR_PLANS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="radio"
                  aria-checked={planKey === item.key}
                  onClick={() => setPlanKey(item.key)}
                  className={`flex min-h-[52px] flex-col items-center justify-center rounded-lg px-2 text-sm font-medium transition-colors ${
                    planKey === item.key
                      ? 'bg-content text-canvas'
                      : 'text-content-body hover:text-content'
                  }`}
                >
                  {t(item.label)}
                  <span
                    className={`text-xs font-normal ${
                      planKey === item.key
                        ? 'text-canvas/70'
                        : 'text-content-muted'
                    }`}
                  >
                    {money(prices[item.key].cents)} {t(item.unit)}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="flex items-baseline justify-between gap-4">
              <span className={fieldLabel}>
                {t('New customers each month')}
              </span>
              <span className="text-lg font-semibold tabular-nums text-content">
                {customers}
              </span>
            </span>
            <input
              type="range"
              min={1}
              max={50}
              step={1}
              value={customers}
              onChange={(event) => setCustomers(Number(event.target.value))}
              aria-valuetext={t(
                countKey(locale, customers, {
                  one: '{p0} new customer each month',
                  few: '{p0} new customers each month (2–4)',
                  other: '{p0} new customers each month',
                }),
                { p0: customers }
              )}
              className="mt-3 w-full accent-signal-green"
            />
            <span
              className="mt-1 flex justify-between text-xs text-content-ash"
              aria-hidden="true"
            >
              <span>1</span>
              <span>50</span>
            </span>
          </label>
        </div>

        <div className="flex flex-col justify-center" aria-live="polite">
          <dl className="grid gap-6 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-content-muted">
                {t('A month')}
              </dt>
              <dd className="mt-1 text-4xl font-semibold tabular-nums text-signal-green">
                {money(monthly)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-content-muted">
                {t('In your first year')}
              </dt>
              <dd className="mt-1 text-4xl font-semibold tabular-nums text-content">
                {money(firstYear)}
              </dd>
            </div>
          </dl>
          <p className="mt-5 text-sm leading-6 text-content-body">
            {t('{p0} from each license, paid once.', {
              p0: formatCents(perPayment, { locale }),
            })}
          </p>
          <p className="mt-3 text-xs leading-5 text-content-ash">
            <I18nText
              source={
                'List prices before tax. With a discount, you earn {p0}% of what the customer actually paid.'
              }
              values={{ p0: terms.commission_rate }}
            />
          </p>
        </div>
      </div>
    </section>
  )
}

export function HowItWorks() {
  const { t, locale } = useI18n()

  const steps = [
    {
      title: 'Apply',
      body: "Tell us who you reach and how you'd share Enconvo. We read every application ourselves.",
    },
    {
      title: 'Share your link',
      body: 'Once approved, your link earns cash instead of Cloud points. It is one link per person: your invite link, enconvo.com/?via=yourcode and your promotion code all count as you. You also get images and ready-made text for posts, videos, newsletters and reviews.',
    },
    {
      title: 'Watch it add up',
      body: 'Your dashboard shows visitors, sign-ups, customers and every commission as it happens.',
    },
  ]
  return (
    <section>
      <h2 className="text-2xl font-semibold text-content">
        {t('How the Enconvo Affiliate program works')}
      </h2>
      <ol className="mt-6 grid gap-4 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className={`flex gap-4 ${card} p-6`}>
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-content text-sm font-semibold text-canvas">
              {index + 1}
            </span>
            <div>
              <div className="font-medium text-content">{t(step.title)}</div>
              <p className="mt-1 text-sm leading-6 text-content-muted">
                {t(step.body)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function AffiliateFaq({ terms }: { terms: ProgramTerms }) {
  const { t, locale } = useI18n()

  const minimum = formatCents(terms.minimum_payout, {
    ...{ cents: false },
    locale,
  })
  const faqs = [
    {
      q: 'What counts as a referral?',
      a: t(
        "Anyone who opens your link and pays within {p0} days. Licenses, extra seats, and Cloud plans and their renewals all earn a commission (Cloud points packs don't), and the customer stays yours for their later purchases. If they open someone else's link before paying, the last link they opened wins, and a promotion code entered at checkout wins over any link.",
        { p0: terms.cookie_days }
      ),
    },
    {
      q: 'When do I get paid?',
      a: t(
        'Subscription commissions are payable at once. Lifetime license commissions become payable {p0} days after the payment, when the refund window has passed. On the 1st of each month we pay every payable balance of {p1} or more by PayPal or Wise, in USD. Smaller balances carry over to the next month.',
        { p0: terms.hold_days, p1: minimum }
      ),
    },
    {
      q: 'I already share my Enconvo link. What changes when I join?',
      a: t(
        "You keep the same link. Before you're approved, it earns {p0}% of a friend's first payment within {p1} days of their sign-up, in Cloud points (50,000 points = $1). Once you're approved, new referrals earn cash commissions instead, renewals included, and the points you already earned stay yours. One payment never pays both a commission and points.",
        { p0: INVITER_TERMS.ratePercent, p1: INVITER_TERMS.windowDays }
      ),
    },
    {
      q: 'What happens when a customer gets a refund or disputes a charge?',
      a: t(
        'The commission on that payment is taken back. A dispute that we win gives it back. If it was already paid out, it comes off your next payout.'
      ),
    },
    {
      q: 'Can I see who I referred?',
      a: t(
        'Yes. Your dashboard lists each referral with a masked email such as j***@gmail.com, when they joined, their plan, what they paid and your commission.'
      ),
    },
    {
      q: 'Can I buy Enconvo through my own link?',
      a: t(
        "You can, but your own purchases don't earn a commission. We review purchases that look like your own, such as one made with another of your email addresses or your payout email, or from a browser you're signed in on. If it's a self-referral, we void its commission."
      ),
    },
    {
      q: 'Do I need an Enconvo license to apply?',
      a: t(
        'No. You need a free Enconvo account, so your dashboard and payouts have somewhere to live.'
      ),
    },
    {
      q: "What if my application isn't approved?",
      a: t(
        'We tell you why, and you can apply again 60 days later. Your link keeps earning Cloud points in the meantime.'
      ),
    },
  ]
  return (
    <section>
      <h2 className="text-2xl font-semibold text-content">
        {t('Affiliate program FAQ')}
      </h2>
      <div className="mt-4 divide-y divide-hairline border-y border-hairline">
        {faqs.map((faq, index) => (
          <details key={faq.q} className="group" open={index === 0}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-base font-medium text-content [&::-webkit-details-marker]:hidden">
              {t(faq.q)}
              <span
                className="text-xl leading-none text-content-muted transition-transform group-open:rotate-45"
                aria-hidden="true"
              >
                +
              </span>
            </summary>
            <p className="-mt-1 max-w-3xl pb-5 text-[15px] leading-7 text-content-body">
              {faq.a}
            </p>
          </details>
        ))}
      </div>
      <p className="mt-6 text-sm text-content-muted">
        {t('The full rules are in the')}{' '}
        <Link
          href="/affiliate/terms"
          className="text-signal-blue hover:underline"
        >
          {t('Affiliate program terms')}
        </Link>
        {t('. Anything else? Email')}{' '}
        <a
          href={localizePath(`mailto:${SUPPORT_EMAIL}`, locale)}
          className="text-signal-blue hover:underline"
        >
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
    </section>
  )
}

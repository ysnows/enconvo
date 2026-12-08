import { I18nText } from '@/i18n/I18nText'
import { i18nStaticProps } from '@/i18n/server'
import { localizePath, canonicalUrl } from '@/i18n/locale'
import { useI18n } from '@/i18n/I18nProvider'
import { useEffect, useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { Footer } from '@/components/Footer'
import { metaLabel } from '@/components/landing-styles'
import { SiteNav } from '@/components/SiteNav'
import {
  AFFILIATE_TERMS_UPDATED,
  DEFAULT_TERMS,
  fetchProgramTerms,
  formatCents,
  SUPPORT_EMAIL,
  type ProgramTerms,
} from '@/lib/affiliate-program'

// Unified Referral & Affiliate terms that /affiliate, /i/<code>, /redeem/<code>, and the app
// invite page link to. AFFILIATE_TERMS_VERSION stays unchanged so existing Affiliates do not have
// to re-accept; AFFILIATE_TERMS_UPDATED dates the visible page.

function sections(terms: ProgramTerms, locale: string) {
  const minimum = formatCents(terms.minimum_payout, { cents: false, locale })
  const friendDiscount =
    typeof terms.friend_discount_percent === 'number' ? terms.friend_discount_percent : 0
  return [
    {
      title: 'Joining',
      body: [
        'Every Enconvo account — free or paid — is automatically a referrer with a personal link (enconvo.com/i/yourcode) and referral code. No application is required to share your link and earn rewards.',
        'Applying on enconvo.com/affiliate is optional and is only needed if you want a custom Stripe promotion code, a custom link code, or a higher commission rate. We review every partner application and may approve or decline it at our discretion. If declined, your standard referral link keeps working and you may apply again 60 days later.',
        'Each person has one referral account. Your /i/yourcode link, your ?via=yourcode link, and any linked promotion code all belong to the same account and never pay twice on the same payment.',
      ],
    },
    {
      title: 'Friend discount and what you earn',
      body: [
        friendDiscount > 0
          ? `Friends who open your link or enter your code get ${friendDiscount}% off their first real purchase of a Lifetime license (Standard, Premium, or Teams) or the first billing period of a Cloud plan (first month on monthly, first year on yearly), applied automatically at checkout. The discount never applies to Cloud points packs or standalone extra Teams seats. One discount applies per checkout: if your account has a larger promotion code or a larger sale is running, that larger discount is used with no stacking.`
          : 'When a first-purchase friend discount is enabled for the program, it applies automatically at checkout on a friend’s first real purchase of a Lifetime license or the first billing period of a Cloud plan (never on Cloud points packs or standalone extra Teams seats), with one discount per checkout and no stacking.',
        `You earn ${terms.commission_rate}% of what a referred friend pays (unless we agreed a different rate with you). This covers Lifetime licenses, Cloud plans, Cloud renewals, and later upgrades. Cloud points packs and standalone extra Teams seat add-ons do not earn a commission.`,
        'The commission is calculated on what the customer actually paid, after discounts and before taxes. Payments in currencies other than US dollars, purchases made outside enconvo.com, and free grants or Redeem codes do not earn a commission.',
        'A rate change applies to payments made after the change. Rewards already recorded keep the rate they were recorded at.',
      ],
    },
    {
      title: 'Who counts as your referral',
      body: [
        `A visitor becomes your referral when they open your link, enter your code, or redeem one of your Redeem codes and pay within ${terms.cookie_days} days. If they open another person's link before paying, the last link they opened gets the referral. A promotion code entered at checkout takes precedence over any link.`,
        `Someone who signs up or signs in to Enconvo after opening your link stays your referral for ${terms.cookie_days} days from their latest link open or code entry, so a purchase in the app or on another device still counts unless they open another referrer's link in between.`,
        "A customer who buys through your link or promotion code stays yours: their Cloud renewals, upgrades, and later qualifying purchases on enconvo.com earn you rewards for as long as they keep paying. A link opened or code entered after someone has already made a real payment counts only for a positive upgrade to a higher tier in a line they already hold (Standard to Premium or Teams; Plus to Pro or Max). Code-granted licenses and no-card trial months do not count as a prior paid purchase.",
        'Tracking relies on a first-party cookie and account attribution. Automated traffic and crawlers are excluded. If you can show us that a subscribing customer came from you without automated tracking, write to us: we may, at our discretion, credit their subscription going forward.',
      ],
    },
    {
      title: 'Release, refunds and disputes',
      body: [
        `Rewards on Cloud plan payments (first purchase, renewals, and upgrades) release the same day. Rewards on Lifetime licenses are held for ${terms.hold_days} days after payment to cover our refund window, then release automatically.`,
        'If a payment is refunded, its reward is reversed in proportion to the refunded amount. If a customer disputes a payment with their bank, its reward is reversed while the dispute is open and restored if the dispute is decided in our favor. For Cloud points payouts, reversals deduct from your points balance down to a floor of 0; for cash payouts, reversals of already-paid rewards are subtracted from future payouts.',
      ],
    },
    {
      title: 'Payouts',
      body: [
        'By default, released rewards are credited automatically as Enconvo Cloud points at $1 = 50,000 points (1 cent = 500 points), with no minimum balance and no payout forms.',
        `You may switch your payout method to PayPal or Wise in your account or the Enconvo app after accepting these terms and entering your payout details. Cash balances of ${minimum} or more are paid in US dollars on the 1st of each month; smaller balances carry over to the next month.`,
        'Switching from cash to Cloud points converts any unpaid payable cash balance to Cloud points immediately. Switching from Cloud points to cash applies only to rewards released afterwards; Cloud points already credited never convert back into cash.',
        'You are responsible for keeping your payout details accurate, for any fees your payment provider charges, and for declaring and paying any taxes on your earnings. To protect your earnings, if you change your cash payout account after a payout, we may confirm the change with you before sending the next payout.',
      ],
    },
    {
      title: 'Redeem codes',
      body: [
        'Enconvo may issue multi-use Redeem codes to selected referrers to share with friends for a no-card month of Cloud (Plus, Pro, or Max) or a Lifetime license (Standard or Premium).',
        'A Redeem code is for sharing with other people only: the owner of a Redeem code can never redeem their own code. Each account may redeem a given code at most once, and accounts that already hold that tier or higher in the same line cannot redeem it (a refused attempt never spends a use).',
        'Redeeming a code links the referral to the code owner without counting as a paid purchase, so the friend still qualifies for the first-purchase friend discount if they buy later. Enconvo may adjust uses, update expiry, or disable a Redeem code at any time; disabling stops new redemptions immediately while grants already claimed remain active.',
      ],
    },
    {
      title: 'Promoting Enconvo',
      body: [
        'Describe Enconvo honestly. Do not invent features, prices, discounts, or deadlines, and disclose that you earn a reward when recommending Enconvo as required by law.',
        'You may not send spam or unsolicited messages, bid on search ads for "Enconvo" or close variants, run ads or sites that impersonate Enconvo, use misleading coupon or deal sites, use cookie stuffing, forced clicks or hidden links, or buy through your own link. Your own purchases never earn a reward.',
        'You may use the Enconvo name and logo only to refer to Enconvo, without changing them or implying that Enconvo endorses you.',
      ],
    },
    {
      title: 'Pausing and ending',
      body: [
        "We may pause your referral code or suspend your referral account if you break these terms or if we see fraud or abuse. Referrals that look like self-referrals are held for review. Rewards from a referral that broke these terms are voided across all purchases of that customer.",
        'You can opt out at any time by emailing us. Unless your account was closed for breaking these terms, we pay your remaining payable cash balance once it reaches the minimum.',
        'We may change or end the referral program. Changes take effect when published on this page; rewards already recorded follow the terms in place when they were earned.',
      ],
    },
    {
      title: 'Everything else',
      body: [
        'You are an independent referrer or partner, not an employee, agent, or representative of Enconvo. The Enconvo terms of use and privacy policy also apply.',
        'Customer emails shown in your referral dashboard are masked. Do not try to identify, contact, or market to customers through them.',
      ],
    },
  ]
}

export default function AffiliateTermsPage() {
  const { t, locale } = useI18n()

  const [terms, setTerms] = useState<ProgramTerms>(DEFAULT_TERMS)
  useEffect(() => {
    let cancelled = false
    void fetchProgramTerms().then((result) => {
      if (!cancelled && result.ok) setTerms(result.data)
    })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      <Head>
        <title>{t('Referral terms - Enconvo')}</title>
        <meta
          name="description"
          content={t(
            'The rules of Enconvo referrals and the Affiliate program: friend discount, commissions, Cloud points and cash payouts, Redeem codes, and promotion.'
          )}
        />
        <link
          rel="canonical"
          href={canonicalUrl('/affiliate/terms', locale)}
          key="canonical"
        />
      </Head>
      <div className="min-h-screen bg-canvas text-content">
        <SiteNav />
        <main className="mx-auto max-w-3xl px-6 pb-24 pt-36">
          <p className={metaLabel}>{t('Referral program')}</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight sm:text-5xl sm:leading-[1.1]">
            {t('Referral terms')}
          </h1>
          <p className="mt-5 text-base leading-7 text-content-body">
            <I18nText
              source={
                'These terms apply to everyone sharing Enconvo referral links, Redeem codes, or participating as an Affiliate partner. Last updated {p0}.'
              }
              values={{
                p0: new Intl.DateTimeFormat(locale, {
                  dateStyle: 'long',
                  timeZone: 'UTC',
                }).format(new Date(`${AFFILIATE_TERMS_UPDATED}T00:00:00Z`)),
              }}
            />
          </p>
          <div className="mt-12 space-y-12">
            {sections(terms, locale).map((section, index) => (
              <section key={section.title}>
                <h2 className="text-xl font-semibold text-content">
                  <span className="me-3 text-content-ash">{index + 1}.</span>
                  {t(section.title)}
                </h2>
                <div className="mt-4 space-y-4 text-[15px] leading-7 text-content-body">
                  {section.body.map((paragraph) => (
                    <p key={paragraph}>{t(paragraph)}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <div className="mt-16 flex flex-wrap gap-x-6 gap-y-2 border-t border-hairline pt-6 text-sm text-content-muted">
            <Link
              href="/account"
              prefetch={false}
              className="text-signal-blue hover:underline"
            >
              {t('Go to your account')}
            </Link>
            <Link
              href="/affiliate"
              prefetch={false}
              className="text-signal-blue hover:underline"
            >
              {t('Partner program')}
            </Link>
            <a
              href={localizePath(`mailto:${SUPPORT_EMAIL}`, locale)}
              className="hover:text-content"
            >
              {SUPPORT_EMAIL}
            </a>
          </div>
        </main>
        <Footer />
      </div>
    </>
  )
}

export const getStaticProps = i18nStaticProps('/affiliate/terms')

import { canonicalUrl, locales, type Locale } from '@/i18n/locale'
import {
  lifetimePrices,
  lifetimeSale,
  saleCents,
  TEAMS_BASE_SEATS,
  teamsCents,
} from '@/lib/lifetime-pricing'
import { SUBSCRIPTION_CENTS } from '@/lib/stripe-prices'
import { heroTabs } from './heroShowcase'
import { SITE_DESCRIPTION, SITE_URL } from './siteMetadata'

// JSON-LD for search engines. Describe verifiable product facts, without inventing ratings or
// review counts: the site shows no ratings, so there is no aggregateRating or review.

type Translate = (source: string) => string

const HOMEPAGE_TITLE =
  'Desktop AI Assistant & Agent (Mac, Windows, Linux) | Enconvo'

// The Cloud plan behind each subscription lookup key, as the pricing cards name them
// (CLOUD_TIERS in components/Pricing.tsx).
const CLOUD_PLANS: { key: string; name: string; period: 'month' | 'year' }[] = [
  { key: 'starter_monthly', name: 'Starter', period: 'month' },
  { key: 'starter_yearly', name: 'Starter', period: 'year' },
  { key: 'monthly', name: 'Plus', period: 'month' },
  { key: 'yearly', name: 'Plus', period: 'year' },
  { key: 'pro_monthly', name: 'Pro', period: 'month' },
  { key: 'pro_yearly', name: 'Pro', period: 'year' },
  { key: 'max_monthly', name: 'Max', period: 'month' },
]

// Lifetime prices and sales change at midnight in Los Angeles (lib/lifetime-pricing.ts).
const SALE_TIME_ZONE = 'America/Los_Angeles'

function saleWindow(
  now: number
): { now: number; lastDay: string } | undefined {
  const sale = lifetimeSale(now)
  if (!sale) return undefined
  return {
    now,
    lastDay: new Intl.DateTimeFormat('en-CA', {
      timeZone: SALE_TIME_ZONE,
    }).format(Date.parse(sale.until) - 60_000),
  }
}

const price = (cents: number) =>
  cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100)

const organization = {
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: 'Enconvo',
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/logo.webp`,
  sameAs: [
    'https://github.com/enconvo',
    'https://twitter.com/enconvo_ai',
    'https://www.youtube.com/@enconvo',
  ],
}

/** One thing for sale, at `cents`, bought from the page at `url`. */
const offer = (name: string, cents: number, url: string) => ({
  '@type': 'Offer',
  name,
  price: price(cents),
  priceCurrency: 'USD',
  url,
})

/**
 * Each Cloud plan, monthly and yearly, at the price it renews at. With `sale`, its offer is the
 * first payment at the sale's price, followed by the price it renews at one period later.
 */
function cloudPlanOffers(
  url: string,
  t: Translate,
  sale?: { now: number; lastDay: string }
) {
  return CLOUD_PLANS.map(({ key, name, period }) => {
    const cents = SUBSCRIPTION_CENTS[key]
    const unitCode = period === 'month' ? 'MON' : 'ANN'
    const spec = (specCents: number) => ({
      '@type': 'UnitPriceSpecification',
      price: price(specCents),
      priceCurrency: 'USD',
      billingDuration: period === 'month' ? 'P1M' : 'P1Y',
      referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode },
    })
    const plan = `${t(name)} (${t('Cloud Plan')})`
    if (!sale)
      return { ...offer(plan, cents, url), priceSpecification: spec(cents) }
    // A sale comes off the first month or year only (the Cloud card's "First month, then …"):
    // the offer is that first payment, and the regular price takes over one period later.
    const firstCents = saleCents(cents, sale.now)
    return {
      ...offer(plan, firstCents, url),
      priceValidUntil: sale.lastDay,
      priceSpecification: [
        { ...spec(firstCents), priceType: 'https://schema.org/SalePrice' },
        {
          ...spec(cents),
          priceType: 'https://schema.org/ListPrice',
          billingStart: 1,
          unitCode,
        },
      ],
    }
  })
}

/**
 * What the homepage's pricing section sells at `now`: the free tier, the lifetime licenses at
 * their scheduled price (with a running sale taken off, as the cards show it), and the Cloud
 * plans at the price they renew at, or during a sale at the first payment's price followed by
 * the price they renew at.
 */
function pricingOffers(pricingUrl: string, t: Translate, now: number) {
  const prices = lifetimePrices(now)
  const sale = saleWindow(now)
  return [
    offer(t('Free tier'), 0, pricingUrl),
    ...(
      [
        ['Standard', prices.standard.cents],
        ['Premium', prices.premium.cents],
        ['Teams', teamsCents(TEAMS_BASE_SEATS, now)],
      ] as const
    ).map(([name, cents]) => ({
      ...offer(
        `${t(name)} (${t('Lifetime License')})`,
        saleCents(cents, now),
        pricingUrl
      ),
      ...(sale ? { priceValidUntil: sale.lastDay } : {}),
    })),
    ...cloudPlanOffers(pricingUrl, t, sale),
  ]
}

/**
 * The desktop app. Its `@id` is the localized homepage's, so every page that describes it
 * names the same thing. `offers` defaults to the free tier alone, for pages that show no prices.
 */
function softwareApplication(
  locale: Locale,
  t: Translate,
  offers?: Record<string, unknown>[]
) {
  const home = canonicalUrl('/', locale)
  return {
    '@type': 'SoftwareApplication',
    '@id': `${home}#application`,
    name: 'Enconvo',
    url: home,
    description: t(SITE_DESCRIPTION),
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'macOS 14 or later, Windows 10 or later, Linux',
    processorRequirements: 'Apple Silicon, or 64-bit Intel or AMD',
    downloadUrl: 'https://api.enconvo.com/app/download',
    screenshot: `${SITE_URL}/posters/app-sidebar.jpg`,
    image: `${SITE_URL}/og/enconvo-speak-select-ask-v3.jpg`,
    publisher: { '@id': `${SITE_URL}/#organization` },
    featureList: heroTabs.map((tab) => `${tab.productName}: ${t(tab.tagline)}`),
    inLanguage: locale,
    offers: offers ?? [
      {
        '@type': 'Offer',
        name: t('Free tier'),
        price: '0',
        priceCurrency: 'USD',
        url: `${home}#pricing`,
      },
    ],
  }
}

/** The homepage: who makes Enconvo, the site, the page, the app with its prices, and the FAQ. */
export function getHomepageStructuredData(
  locale: Locale,
  t: Translate,
  now: number,
  faqPage: Record<string, unknown>
) {
  const url = canonicalUrl('/', locale)
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization,
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: 'Enconvo',
        url: `${SITE_URL}/`,
        publisher: { '@id': `${SITE_URL}/#organization` },
        inLanguage: locales,
      },
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: t(HOMEPAGE_TITLE),
        description: t(SITE_DESCRIPTION),
        isPartOf: { '@id': `${SITE_URL}/#website` },
        mainEntity: { '@id': `${url}#application` },
        inLanguage: locale,
      },
      softwareApplication(locale, t, pricingOffers(`${url}#pricing`, t, now)),
      faqPage,
    ],
  }
}

/** The download page: the page and the app it downloads. It shows no prices. */
export function getDownloadStructuredData(
  locale: Locale,
  t: Translate,
  title: string,
  description: string
) {
  const url = canonicalUrl('/download', locale)
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: title,
        description,
        isPartOf: { '@id': `${SITE_URL}/#website` },
        mainEntity: { '@id': `${canonicalUrl('/', locale)}#application` },
        inLanguage: locale,
      },
      softwareApplication(locale, t),
    ],
  }
}

/**
 * The Cloud pricing page: the page, the app with the Cloud plans at what a buyer pays at `now`
 * (matching the homepage offers and checkout during and after a sale), and the billing questions
 * its FAQ answers whatever the live catalog says, as `[question, answer]` in English.
 */
export function getCloudPricingStructuredData(
  locale: Locale,
  t: Translate,
  now: number,
  title: string,
  description: string,
  faq: readonly (readonly [string, string])[]
) {
  const url = canonicalUrl('/cloud-pricing', locale)
  const pricingUrl = `${canonicalUrl('/', locale)}#pricing`
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: title,
        description,
        isPartOf: { '@id': `${SITE_URL}/#website` },
        mainEntity: { '@id': `${canonicalUrl('/', locale)}#application` },
        inLanguage: locale,
      },
      softwareApplication(
        locale,
        t,
        cloudPlanOffers(pricingUrl, t, saleWindow(now))
      ),
      {
        '@type': 'FAQPage',
        '@id': `${url}#faq`,
        url,
        inLanguage: locale,
        mainEntity: faq.map(([question, answer]) => ({
          '@type': 'Question',
          name: t(question),
          acceptedAnswer: { '@type': 'Answer', text: t(answer) },
        })),
      },
    ],
  }
}

/** JSON for a `<script type="application/ld+json">`, safe inside HTML. */
export function jsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

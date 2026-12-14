import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

// The homepage's JSON-LD offers name the same prices as its pricing cards: each Cloud plan at
// the list price its card shows for that billing period (CLOUD_TIERS in Pricing.tsx), or during
// a sale at the card's first payment followed by that list price, and the lifetime licenses with
// a sale's last day only while the sale runs. Both the homepage and the Cloud pricing page
// refresh hourly (revalidate in pages/index.tsx and pages/cloud-pricing.tsx), so an ended sale
// leaves their JSON-LD and cards within the hour.
//
// Run: node --test scripts/structured-data-prices.test.mjs

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  target: ts.ScriptTarget.ES2020,
}

async function load(path, mock = {}) {
  const url = new URL(path, import.meta.url)
  const { outputText } = ts.transpileModule(await readFile(url, 'utf8'), {
    compilerOptions,
  })
  const module = { exports: {} }
  const require = createRequire(url)
  new Function('require', 'module', 'exports', outputText)(
    (name) =>
      Object.hasOwn(mock, name)
        ? mock[name]
        : /\.(?:webp|png|jpe?g|svg)$/.test(name)
        ? { __esModule: true, default: { src: name } }
        : require(name),
    module,
    module.exports
  )
  return module.exports
}

// CLOUD_TIERS is a plain literal inside the component file: read it without rendering React.
async function cloudTiers() {
  return literal('../src/components/Pricing.tsx', 'CLOUD_TIERS')
}

/** The value of the plain literal `name` is declared as in the .tsx file at `path`. */
async function literal(path, name) {
  const file = new URL(path, import.meta.url)
  const source = ts.createSourceFile(
    file.pathname,
    await readFile(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
  let text
  source.forEachChild(function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === name) {
      let value = node.initializer
      while (ts.isAsExpression(value)) value = value.expression
      text = value.getText(source)
    } else node.forEachChild(visit)
  })
  assert.ok(text, `${name} is in ${path}`)
  return vm.runInNewContext(`(${text})`)
}

const cents = (price) => Math.round(Number(price.replace(/[$,]/g, '')) * 100)
const amount = (value) => Math.round(Number(value) * 100)

async function structuredData() {
  const lifetimePricing = await load('../src/lib/lifetime-pricing.ts')
  const stripePrices = await load('../src/lib/stripe-prices.ts', {
    './lifetime-pricing': lifetimePricing,
  })
  const structuredData = await load('../src/data/structuredData.ts', {
    '@/i18n/locale': {
      locales: ['en'],
      canonicalUrl: (path) => `https://www.enconvo.com${path}`,
    },
    '@/lib/lifetime-pricing': lifetimePricing,
    '@/lib/stripe-prices': stripePrices,
    './heroShowcase': { heroTabs: [] },
    './siteMetadata': {
      SITE_URL: 'https://www.enconvo.com',
      SITE_DESCRIPTION: '',
    },
  })
  return { lifetimePricing, structuredData }
}

async function homepageOffers(now) {
  const { lifetimePricing, structuredData: data } = await structuredData()
  const graph = data.getHomepageStructuredData(
    'en',
    (s) => s,
    now,
    {}
  )['@graph']
  return {
    lifetimePricing,
    offers: graph.find((node) => node['@type'] === 'SoftwareApplication')
      .offers,
  }
}

// The Cloud card's prices for one billing period at `now`: what the first payment costs (the
// card takes a running sale's percent off it, rounded to the cent) and what each renewal costs.
function cardPrices(card, sale) {
  const renewal = cents(card.price)
  const first = sale
    ? Math.round((renewal * (100 - sale.percentOff)) / 100)
    : renewal
  return { first, renewal }
}

async function checkCloudOffers(now) {
  const tiers = await cloudTiers()
  const { offers, lifetimePricing } = await homepageOffers(now)
  const sale = lifetimePricing.lifetimeSale(now)
  const specs = (offer) => [offer.priceSpecification].flat()
  const cloud = offers.filter((offer) => offer.priceSpecification)
  // Max is sold monthly only since 2026-12-14: it has no yearly offer.
  assert.equal(
    cloud.length,
    tiers.reduce((count, tier) => count + (tier.annual ? 2 : 1), 0),
    'a monthly offer for every tier, and a yearly one for every tier sold yearly'
  )
  for (const tier of tiers) {
    for (const [duration, card] of [
      ['P1M', tier.monthly],
      ...(tier.annual ? [['P1Y', tier.annual]] : []),
    ]) {
      const offer = cloud.find(
        (item) =>
          item.name === `${tier.name} (Cloud Plan)` &&
          specs(item)[0].billingDuration === duration
      )
      const label = `${tier.name} ${duration}${
        sale ? ` during ${sale.coupon}` : ''
      }`
      assert.ok(offer, `${label} has an offer`)
      const { first, renewal } = cardPrices(card, sale)
      assert.equal(offer.priceCurrency, 'USD')
      assert.equal(amount(offer.price), first, `${label}: the first payment`)
      for (const spec of specs(offer)) {
        assert.equal(spec['@type'], 'UnitPriceSpecification')
        assert.equal(spec.priceCurrency, 'USD')
        assert.equal(spec.billingDuration, duration)
      }
      if (!sale) {
        assert.equal(specs(offer).length, 1, label)
        assert.equal(amount(specs(offer)[0].price), renewal, label)
        assert.equal('priceValidUntil' in offer, false, label)
        continue
      }
      const [intro, regular] = specs(offer)
      assert.equal(specs(offer).length, 2, `${label}: intro and renewal`)
      assert.equal(amount(intro.price), first, `${label}: intro price`)
      assert.equal(intro.priceType, 'https://schema.org/SalePrice')
      assert.equal('billingStart' in intro, false)
      assert.equal(amount(regular.price), renewal, `${label}: renewal price`)
      assert.equal(regular.priceType, 'https://schema.org/ListPrice')
      assert.equal(regular.billingStart, 1, `${label}: renews after one period`)
      assert.equal(regular.unitCode, duration === 'P1M' ? 'MON' : 'ANN')
      assert.ok(first < renewal, `${label}: the sale lowers the first payment`)
      assert.equal(
        offer.priceValidUntil,
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Los_Angeles',
        }).format(Date.parse(sale.until) - 60_000),
        label
      )
    }
  }
  return sale
}

test('Cloud plan offers in the homepage JSON-LD match the pricing cards, with and without a sale', async () => {
  const { lifetimePricing } = await homepageOffers(Date.now())
  assert.ok(lifetimePricing.LIFETIME_SALES.length, 'a sale to test against')
  let sawSale = false
  let sawNoSale = false
  for (const sale of lifetimePricing.LIFETIME_SALES) {
    sawSale ||= Boolean(
      await checkCloudOffers(Date.parse(sale.until) - 3_600_000)
    )
    sawNoSale ||= !(await checkCloudOffers(Date.parse(sale.until) + 60_000))
    sawNoSale ||= !(await checkCloudOffers(Date.parse(sale.from) - 60_000))
  }
  await checkCloudOffers(Date.now())
  assert.ok(sawSale, 'checked an instant during a sale')
  assert.ok(sawNoSale, 'checked an instant with no sale')
})

test('Lifetime offers carry priceValidUntil only while a sale runs', async () => {
  const { lifetimePricing } = await homepageOffers(Date.now())
  for (const sale of lifetimePricing.LIFETIME_SALES) {
    const during = (await homepageOffers(Date.parse(sale.until) - 3_600_000))
      .offers
    const after = (await homepageOffers(Date.parse(sale.until) + 60_000)).offers
    const lifetime = (offers) =>
      offers.filter((offer) => offer.name.endsWith('(Lifetime License)'))
    assert.equal(lifetime(during).length, 3)
    const lastDay = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
    }).format(Date.parse(sale.until) - 60_000)
    for (const offer of lifetime(during))
      assert.equal(offer.priceValidUntil, lastDay)
    for (const offer of lifetime(after)) {
      if (lifetimePricing.lifetimeSale(Date.parse(sale.until) + 60_000))
        continue
      assert.equal(
        'priceValidUntil' in offer,
        false,
        `${offer.name} after ${sale.coupon}`
      )
    }
  }
})

function* elements(node) {
  if (Array.isArray(node)) for (const child of node) yield* elements(child)
  else if (node && typeof node === 'object' && node.props) {
    yield node
    yield* elements(node.props.children)
  }
}

// The page as it renders with `billing` picked on its Monthly/Annual switch.
async function renderCloudPricingPage(now, billing = 'monthly') {
  const { lifetimePricing, structuredData: data } = await structuredData()
  const format = await load('../src/lib/cloud-pricing-format.ts')
  const copy = await load('../src/lib/cloud-pricing-copy.ts')
  const localeTools = await load('../src/i18n/locale.ts')
  const translate = (source, values = {}) =>
    source.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? `{${key}}`))
  const HeadStub = ({ children }) => React.createElement('head-stub', null, children)
  const pageSource = await readFile(
    new URL('../src/pages/cloud-pricing.tsx', import.meta.url),
    'utf8'
  )
  const stateNames = [
    ...pageSource
      .slice(pageSource.indexOf('export default function CloudPricingPage'))
      .matchAll(/const \[(\w+), \w+\] = useState/g),
  ].map((m) => m[1])
  // useNow() holds the last state of the page.
  stateNames.push('now')
  let cursor = 0
  const react = {
    ...React,
    useState: (initial) => {
      const name = stateNames[cursor++ % stateNames.length]
      if (name === 'billing') return [billing, () => {}]
      return [typeof initial === 'function' ? initial() : initial, () => {}]
    },
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
  }
  const pageModule = await load('../src/pages/cloud-pricing.tsx', {
    react,
    'next/head': { __esModule: true, default: HeadStub },
    'next/link': {
      __esModule: true,
      default: ({ href, prefetch: _prefetch, children, ...props }) =>
        React.createElement('a', { href, ...props }, children),
    },
    '@/i18n/I18nText': {
      I18nText: ({ source, values = {} }) =>
        React.createElement(
          React.Fragment,
          null,
          ...source.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? values[part] : part))
        ),
    },
    '@/i18n/server': {
      withI18nProps: (fn) => fn,
    },
    '@/i18n/locale': {
      ...localeTools,
      canonicalUrl: (path) => `https://www.enconvo.com${path}`,
    },
    '@/i18n/I18nProvider': {
      useI18n: () => ({ t: translate, locale: 'en' }),
    },
    '@/data/structuredData': data,
    '@/components/Sale': {
      SITE_BUILT_AT: 0,
      saleLastDay: (sale, locale) =>
        new Intl.DateTimeFormat(locale, {
          month: 'long',
          day: 'numeric',
          timeZone: 'America/Los_Angeles',
        }).format(Date.parse(sale.until) - 60_000),
    },
    '@/lib/lifetime-pricing': lifetimePricing,
    '@/components/BrandLockup': { BrandLockup: () => null },
    '@/components/LanguageSwitcher': { LanguageSwitcher: () => null },
    '@/lib/cloud-pricing': { fetchPricingCatalog: async () => null },
    '@/lib/cloud-pricing-format': format,
    '@/lib/cloud-pricing-copy': copy,
    '@/lib/cloud-plan-quotas': await load('../src/lib/cloud-plan-quotas.ts', {}),
    '@/lib/plan-checkout': { startCheckout: async () => true },
    '@/components/RenewalTerms': await load('../src/components/RenewalTerms.tsx', {
      '@/i18n/I18nProvider': { useI18n: () => ({ t: translate, locale: 'en' }) },
    }),
  })
  const tree = pageModule.default({ renderedAt: now })
  const heads = [...elements(tree)].filter((el) => el.type === HeadStub)
  assert.equal(heads.length, 1, 'Cloud pricing renders one <Head>')
  const scripts = [...elements(heads[0].props.children)].filter(
    (el) => el.type === 'script' && el.props.type === 'application/ld+json'
  )
  assert.equal(scripts.length, 1, 'Cloud pricing emits one JSON-LD script inside <Head>')
  const parsed = JSON.parse(scripts[0].props.dangerouslySetInnerHTML.__html)
  const html = renderToStaticMarkup(tree)
  const staticProps = await pageModule.getStaticProps()
  return { parsed, html, staticProps, lifetimePricing }
}

test('the rendered Cloud pricing <Head> emits valid JSON-LD agreeing with homepage offers, cards, FAQ, revalidation, and i18n slice', async () => {
  const tiers = await literal('../src/pages/cloud-pricing.tsx', 'TIERS')
  const faq = await literal('../src/pages/cloud-pricing.tsx', 'BILLING_FAQ')
  const { lifetimePricing } = await structuredData()
  const url = 'https://www.enconvo.com/cloud-pricing'
  const pricingUrl = 'https://www.enconvo.com/#pricing'

  const checkAt = async (now) => {
    const { parsed, html: monthlyHtml, staticProps } = await renderCloudPricingPage(now)
    // The cards sell the yearly offers once Annual is picked on the billing switch.
    const { html: annualHtml } = await renderCloudPricingPage(now, 'annual')
    const html = monthlyHtml + annualHtml
    assert.ok(
      typeof staticProps.revalidate === 'number' &&
        staticProps.revalidate > 0 &&
        staticProps.revalidate <= 3600,
      'getStaticProps revalidates at least hourly across sale boundaries'
    )
    assert.ok(typeof staticProps.props.renderedAt === 'number', 'passes renderedAt')

    const graph = parsed['@graph']
    assert.deepEqual(
      graph.map((node) => node['@type']),
      ['WebPage', 'SoftwareApplication', 'FAQPage']
    )
    assert.equal(graph[0]['@id'], `${url}#webpage`)
    assert.equal(graph[0].mainEntity['@id'], `${graph[1]['@id']}`)

    const homeCloud = (await homepageOffers(now)).offers.filter(
      (offer) => offer.priceSpecification
    )
    assert.deepEqual(
      graph[1].offers,
      homeCloud,
      `Cloud pricing offers match homepage offers at ${new Date(now).toISOString()}`
    )
    assert.equal(
      graph[1].offers.length,
      tiers.reduce((count, tier) => count + (tier.annualCents ? 2 : 1), 0)
    )
    for (const offer of graph[1].offers) assert.equal(offer.url, pricingUrl)

    // Verify rendered cards agree with the JSON-LD offers during and after a sale.
    const sale = lifetimePricing.lifetimeSale(now)
    for (const tier of tiers) {
      const monthly = lifetimePricing.usd(lifetimePricing.saleCents(tier.monthlyCents, now))
      assert.ok(monthlyHtml.includes(monthly), `card displays ${monthly}`)
      if (tier.annualCents) {
        const annual = lifetimePricing.usd(lifetimePricing.saleCents(tier.annualCents, now))
        assert.ok(annualHtml.includes(annual), `annual card displays ${annual}`)
      }
      if (sale) {
        assert.ok(html.includes(tier.monthly), `card shows struck list price ${tier.monthly}`)
        if (tier.annual) assert.ok(html.includes(tier.annual), `card shows renewal annual ${tier.annual}`)
      }
    }

    assert.equal(faq.length, 4)
    assert.deepEqual(
      graph[2].mainEntity.map((item) => [item.name, item.acceptedAnswer.text]),
      Array.from(faq, ([question, answer]) => [question, answer])
    )
    for (const [question, answer] of faq) {
      assert.ok(html.includes(question), `rendered FAQ includes question: ${question}`)
      assert.ok(html.includes(answer), `rendered FAQ includes answer: ${answer}`)
    }
  }

  for (const sale of lifetimePricing.LIFETIME_SALES) {
    await checkAt(Date.parse(sale.until) - 3_600_000)
    await checkAt(Date.parse(sale.until) + 60_000)
    await checkAt(Date.parse(sale.from) - 60_000)
  }
  await checkAt(Date.now())

  // Verify message-map.json['/cloud-pricing'] ships every key getCloudPricingStructuredData translates.
  const map = JSON.parse(
    await readFile(new URL('../src/i18n/message-map.json', import.meta.url), 'utf8')
  )
  const slice = new Set(map['/cloud-pricing'])
  const { SITE_DESCRIPTION } = await load('../src/data/siteMetadata.ts')
  const { heroTabs } = await load('../src/data/heroShowcase.tsx', {
    react: React,
  })
  for (const required of [
    'Cloud Plan',
    'Starter',
    'Plus',
    'Pro',
    'Max',
    SITE_DESCRIPTION,
    ...faq.flat(),
    ...heroTabs.map((tab) => tab.tagline),
  ]) {
    assert.ok(slice.has(required), `/cloud-pricing i18n slice includes ${JSON.stringify(required)}`)
  }
})

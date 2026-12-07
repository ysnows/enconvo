import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

// The homepage's JSON-LD offers name the same prices as its pricing cards: each Cloud plan at
// the list price its card shows for that billing period (CLOUD_TIERS in Pricing.tsx), or during
// a sale at the card's first payment followed by that list price, and the lifetime licenses with a sale's last day only while the sale runs. The homepage refreshes
// hourly (revalidate in pages/index.tsx), so an ended sale leaves its JSON-LD within the hour.
// The Cloud pricing page's JSON-LD names each plan at the list price its plan cards show (TIERS
// in pages/cloud-pricing.tsx), sale or not, since that page shows none, and carries the FAQ
// answers that don't depend on the live catalog (BILLING_FAQ there).
//
// Run: node --test scripts/structured-data-prices.test.mjs

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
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
    (name) => (Object.hasOwn(mock, name) ? mock[name] : require(name)),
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
  assert.equal(
    cloud.length,
    tiers.length * 2,
    'a monthly and a yearly offer for every tier'
  )
  for (const tier of tiers) {
    for (const [duration, card] of [
      ['P1M', tier.monthly],
      ['P1Y', tier.annual],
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

test("the Cloud pricing page agrees with the homepage offers during and after a sale, and carries its catalog-free FAQ", async () => {
  const tiers = await literal('../src/pages/cloud-pricing.tsx', 'TIERS')
  const faq = await literal('../src/pages/cloud-pricing.tsx', 'BILLING_FAQ')
  const { lifetimePricing, structuredData: data } = await structuredData()
  const url = 'https://www.enconvo.com/cloud-pricing'
  const pricingUrl = 'https://www.enconvo.com/#pricing'
  const checkAt = async (now) => {
    const graph = data.getCloudPricingStructuredData(
      'en',
      (s) => s,
      now,
      'Title',
      'Description',
      faq
    )['@graph']
    assert.deepEqual(
      graph.map((node) => node['@type']),
      ['WebPage', 'SoftwareApplication', 'FAQPage']
    )
    assert.equal(graph[0]['@id'], `${url}#webpage`)
    assert.equal(graph[0].name, 'Title')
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
      tiers.length * 2,
      'a monthly and a yearly offer for every tier'
    )
    for (const offer of graph[1].offers) assert.equal(offer.url, pricingUrl)
    assert.equal(faq.length, 4)
    assert.deepEqual(
      graph[2].mainEntity.map((item) => [item.name, item.acceptedAnswer.text]),
      faq.map(([question, answer]) => [question, answer])
    )
  }
  for (const sale of lifetimePricing.LIFETIME_SALES) {
    await checkAt(Date.parse(sale.until) - 3_600_000)
    await checkAt(Date.parse(sale.until) + 60_000)
    await checkAt(Date.parse(sale.from) - 60_000)
  }
  await checkAt(Date.now())
  const page = await readFile(
    new URL('../src/pages/cloud-pricing.tsx', import.meta.url),
    'utf8'
  )
  assert.match(page, /\.\.\.BILLING_FAQ,/, "the page's FAQ shows the same answers")
})

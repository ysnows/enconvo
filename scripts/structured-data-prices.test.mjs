import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

// The homepage's JSON-LD offers name the same prices as its pricing cards: each Cloud plan at
// the list price its card shows for that billing period (CLOUD_TIERS in Pricing.tsx), and the
// lifetime licenses with a sale's last day only while the sale runs. The homepage refreshes
// hourly (revalidate in pages/index.tsx), so an ended sale leaves its JSON-LD within the hour.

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
  const file = new URL('../src/components/Pricing.tsx', import.meta.url)
  const source = ts.createSourceFile(
    file.pathname,
    await readFile(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
  let literal
  source.forEachChild(function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(source) === 'CLOUD_TIERS'
    )
      literal = node.initializer.getText(source)
    else node.forEachChild(visit)
  })
  assert.ok(literal, 'CLOUD_TIERS is in Pricing.tsx')
  return vm.runInNewContext(`(${literal})`)
}

const cents = (price) => Math.round(Number(price.replace(/[$,]/g, '')) * 100)
const amount = (value) => Math.round(Number(value) * 100)

async function homepageOffers(now) {
  const lifetimePricing = await load('../src/lib/lifetime-pricing.ts')
  const stripePrices = await load('../src/lib/stripe-prices.ts', {
    './lifetime-pricing': lifetimePricing,
  })
  const structuredData = await load('../src/data/structuredData.ts', {
    '@/i18n/locale': {
      locales: ['en'],
      canonicalUrl: (path) =>
        `https://www.enconvo.com${path === '/' ? '' : path}`,
    },
    '@/lib/lifetime-pricing': lifetimePricing,
    '@/lib/stripe-prices': stripePrices,
    './heroShowcase': { heroTabs: [] },
    './siteMetadata': {
      SITE_URL: 'https://www.enconvo.com',
      SITE_DESCRIPTION: '',
    },
  })
  const graph = structuredData.getHomepageStructuredData(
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

test('Cloud plan offers in the homepage JSON-LD match the prices on the pricing cards', async () => {
  const tiers = await cloudTiers()
  const { offers } = await homepageOffers(Date.now())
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
          item.priceSpecification.billingDuration === duration
      )
      assert.ok(offer, `${tier.name} ${duration} has an offer`)
      assert.equal(
        amount(offer.price),
        cents(card.price),
        `${tier.name} ${duration}`
      )
      assert.equal(offer.priceSpecification.price, offer.price)
      assert.equal(offer.priceCurrency, 'USD')
    }
  }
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

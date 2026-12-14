import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

// Cloud pricing regression tests:
// - Tier discounts read as "X 折" in zh-CN/zh-TW (0.5 → 5 折, 0.25 → 2.5 折, 0.1 → 1 折)
//   and percent off in every other language, never fractions or multipliers.
// - Point quantities format consistently for each locale across Cloud pricing and homepage.
// - Selecting Starter, Plus, Pro, or Max updates the allowance in the summary, policy card, and FAQ.
// - Localized Cloud pricing translates token labels, "+ N more rates", policy headings,
//   catalog descriptions/promotions, free-services checkbox, and category search.
// - Mobile rows give price summaries a full-width second row instead of the 24px chevron column.
// - Boost stays untranslated with no speed wording across all 11 catalogs.
// - No Tailwind opacity modifier outside Tailwind 3's default scale appears under src/.
//
// Run: node --test scripts/cloud-pricing.test.mjs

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
    (name) => (Object.hasOwn(mock, name) ? mock[name] : require(name)),
    module,
    module.exports
  )
  return module.exports
}

const format = await load('../src/lib/cloud-pricing-format.ts')
const copy = await load('../src/lib/cloud-pricing-copy.ts')
const planQuotasLib = await load('../src/lib/cloud-plan-quotas.ts')
const localeTools = await load('../src/i18n/locale.ts')

const OTHER_LOCALES = [
  'zh-CN',
  'zh-TW',
  'ja',
  'ko',
  'es',
  'de',
  'fr',
  'it',
  'pt',
  'nl',
  'pl',
]

async function catalogMessages(locale) {
  if (locale === 'en') return {}
  return JSON.parse(
    await readFile(
      new URL(`../src/i18n/messages/${locale}.json`, import.meta.url),
      'utf8'
    )
  )
}

function makeTranslator(messages) {
  return (source, values = {}) => localeTools.translate(messages, source, values)
}

const SAMPLE_CATALOG = {
  schemaVersion: '1.0',
  catalogVersion: 'sha256:' + 'a'.repeat(64),
  updatedAt: '2026-12-07T00:00:00.000Z',
  currency: 'USD',
  pointPolicy: {
    usdPerPoint: 0.00002,
    pointsPerUsd: 50_000,
    rounding: 'nearest-integer-after-summing',
    minimumPaidChargePoints: 1,
  },
  cloudPolicy: {
    cloudPlanAllowancePoints: 500_000,
    allowanceReset: 'monthly',
    unusedAllowanceRollsOver: false,
    spendOrder: ['subscription', 'topup'],
    subscriptionPointsExpireAtReset: true,
    topupPointsExpire: false,
    redeemableForCash: false,
    transferable: false,
  },
  categories: [
    { id: 'language-models', label: 'Language models', description: '' },
    { id: 'speech-audio', label: 'Speech & audio', description: '' },
    { id: 'search-web', label: 'Search & web', description: '' },
  ],
  providers: ['DeepSeek', 'Moonshot', 'OpenAI', 'Enconvo'],
  offerings: [
    {
      id: 'language-models.deepseek.deepseek-flash',
      title: 'DeepSeek V4.1 Flash',
      provider: 'DeepSeek',
      category: 'language-models',
      status: 'active',
      billingUnit: '1M tokens',
      description: 'Input, output, and cache tokens are priced separately.',
      formula: {
        kind: 'token',
        components: {
          inputTokens: { usdPerMillion: 0.15 },
          outputTokens: { usdPerMillion: 0.6 },
          cacheReadTokens: { usdPerMillion: 0.003 },
        },
      },
      source: { label: 'DeepSeek pricing', url: 'https://example.com', verifiedAt: '2026-12-14' },
      estimable: true,
    },
    {
      id: 'language-models.deepseek.deepseek-v4-pro',
      title: 'DeepSeek V4 Pro',
      provider: 'DeepSeek',
      category: 'language-models',
      status: 'active',
      billingUnit: '1M tokens',
      description: 'Input, output, and cache tokens are priced separately.',
      tierDiscounts: { pro: 0.5, max: 0.25 },
      formula: {
        kind: 'token',
        components: {
          inputTokens: { usdPerMillion: 0.5 },
          outputTokens: { usdPerMillion: 1.5 },
          cacheReadTokens: { usdPerMillion: 0.1 },
        },
      },
      source: { label: 'DeepSeek pricing', url: 'https://example.com', verifiedAt: '2026-12-01' },
      estimable: true,
    },
    {
      id: 'language-models.moonshot.kimi-k3-1-pro',
      title: 'Kimi K3.1 Pro',
      provider: 'Moonshot',
      category: 'language-models',
      status: 'active',
      billingUnit: '1M tokens',
      description: 'Input, output, and cache tokens are priced separately.',
      promotion: {
        type: 'new',
        label: "Newly added — Moonshot's latest Kimi model.",
      },
      formula: {
        kind: 'token',
        components: {
          inputTokens: { usdPerMillion: 0.6 },
          outputTokens: { usdPerMillion: 2.5 },
        },
      },
      source: { label: 'Moonshot pricing', url: 'https://example.com', verifiedAt: '2026-12-01' },
      estimable: true,
    },
    {
      id: 'speech-audio.openai.whisper',
      title: 'Whisper',
      provider: 'OpenAI',
      category: 'speech-audio',
      status: 'active',
      billingUnit: 'minute',
      description: 'Billed from actual audio duration; the final charge has a one-point minimum.',
      formula: { kind: 'duration', unit: 'minute', usdPerUnit: 0.006 },
      source: { label: 'OpenAI pricing', url: 'https://example.com', verifiedAt: '2026-12-01' },
      estimable: true,
    },
    {
      id: 'search-web.enconvo.web-search',
      title: 'Enconvo Web Search',
      provider: 'Enconvo',
      category: 'search-web',
      status: 'active',
      billingUnit: 'search',
      description: 'Free for every signed-in account. Enconvo Cloud web search uses none of your Cloud Points.',
      formula: { kind: 'flat', unit: 'search', usdPerUnit: 0 },
      source: { label: 'Enconvo', url: 'https://example.com', verifiedAt: '2026-12-01' },
      estimable: true,
    },
  ],
}

// The catalog table and its controls, without the plan cards above it or the policy below.
function ratesSection(html) {
  const start = html.indexOf('id="rates"')
  const end = html.indexOf('id="policy"')
  assert.ok(start > 0 && end > start, 'page has the rates and policy sections')
  return html.slice(start, end)
}

async function renderPage({
  locale = 'en',
  state = {},
  now = Date.parse('2026-12-10T00:00:00Z'),
} = {}) {
  const source = await readFile(
    new URL('../src/pages/cloud-pricing.tsx', import.meta.url),
    'utf8'
  )
  const pageBody = source.slice(
    source.indexOf('export default function CloudPricingPage')
  )
  const names = [
    ...pageBody.matchAll(/const \[(\w+), \w+\] = useState/g),
  ].map((m) => m[1])
  // useNow() is called last inside CloudPricingPage.
  names.push('now')
  const messages = await catalogMessages(locale)
  const t = makeTranslator(messages)
  const lifetimePricing = await load('../src/lib/lifetime-pricing.ts')
  const stripePrices = await load('../src/lib/stripe-prices.ts', {
    './lifetime-pricing': lifetimePricing,
  })
  const structuredData = await load('../src/data/structuredData.ts', {
    '@/i18n/locale': {
      locales: ['en', ...OTHER_LOCALES],
      canonicalUrl: (p, l) => localeTools.canonicalUrl(p, l),
    },
    '@/lib/lifetime-pricing': lifetimePricing,
    '@/lib/stripe-prices': stripePrices,
    './heroShowcase': { heroTabs: [] },
    './siteMetadata': { SITE_URL: 'https://www.enconvo.com', SITE_DESCRIPTION: '' },
  })
  const values = { catalog: SAMPLE_CATALOG, ...state }
  let cursor = 0
  const react = {
    ...React,
    useState: (initial) => {
      const name = names[cursor++ % names.length]
      if (Object.hasOwn(values, name)) return [values[name], () => {}]
      return [typeof initial === 'function' ? initial() : initial, () => {}]
    },
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
  }
  const pageModule = await load('../src/pages/cloud-pricing.tsx', {
    react,
    'next/head': { __esModule: true, default: () => null },
    'next/link': {
      __esModule: true,
      default: ({ href, prefetch: _prefetch, children, ...props }) =>
        React.createElement('a', { href, ...props }, children),
    },
    '@/i18n/I18nText': {
      I18nText: ({ source: s, values: v = {} }) =>
        React.createElement(
          React.Fragment,
          null,
          ...t(s)
            .split(/\{(\w+)\}/)
            .map((part, i) => (i % 2 ? v[part] : part))
        ),
    },
    '@/i18n/server': { withI18nProps: (fn) => fn },
    '@/i18n/locale': localeTools,
    '@/i18n/I18nProvider': { useI18n: () => ({ t, locale }) },
    '@/data/structuredData': structuredData,
    '@/components/Sale': { SITE_BUILT_AT: 0, saleLastDay: () => '' },
    '@/lib/lifetime-pricing': lifetimePricing,
    '@/components/BrandLockup': { BrandLockup: () => null },
    '@/components/LanguageSwitcher': { LanguageSwitcher: () => null },
    '@/lib/cloud-pricing': { fetchPricingCatalog: async () => SAMPLE_CATALOG },
    '@/lib/cloud-pricing-format': format,
    '@/lib/cloud-pricing-copy': copy,
    '@/lib/cloud-plan-quotas': planQuotasLib,
    '@/lib/plan-checkout': { startCheckout: async () => true },
    '@/components/RenewalTerms': await load('../src/components/RenewalTerms.tsx', {
      '@/i18n/I18nProvider': { useI18n: () => ({ t, locale }) },
    }),
  })
  return renderToStaticMarkup(
    React.createElement(pageModule.default, { renderedAt: now })
  )
}

test('formatTierDiscount formats 0.5, 0.25, and 0.1 as Chinese 折 and percent off elsewhere', async () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const t = makeTranslator(await catalogMessages(locale))
    assert.equal(format.formatTierDiscount(0.5, locale, t), '5 折', `${locale} 0.5`)
    assert.equal(format.formatTierDiscount(0.25, locale, t), '2.5 折', `${locale} 0.25`)
    assert.equal(format.formatTierDiscount(0.1, locale, t), '1 折', `${locale} 0.1`)
  }
  const enT = makeTranslator({})
  assert.equal(format.formatTierDiscount(0.5, 'en', enT), '50% off')
  assert.equal(format.formatTierDiscount(0.25, 'en', enT), '75% off')
  assert.equal(format.formatTierDiscount(0.1, 'en', enT), '90% off')

  const deT = makeTranslator(await catalogMessages('de'))
  assert.equal(format.formatTierDiscount(0.5, 'de', deT), '50\u00a0% Rabatt')
  assert.equal(format.formatTierDiscount(0.25, 'de', deT), '75\u00a0% Rabatt')
  assert.equal(format.formatTierDiscount(0.1, 'de', deT), '90\u00a0% Rabatt')

  const frT = makeTranslator(await catalogMessages('fr'))
  assert.equal(format.formatTierDiscount(0.5, 'fr', frT), '50\u202f% de réduction')
  assert.equal(format.formatTierDiscount(0.25, 'fr', frT), '75\u202f% de réduction')
  assert.equal(format.formatTierDiscount(0.1, 'fr', frT), '90\u202f% de réduction')

  const esT = makeTranslator(await catalogMessages('es'))
  assert.equal(format.formatTierDiscount(0.5, 'es', esT), '50\u00a0% de descuento')
  assert.equal(format.formatTierDiscount(0.1, 'es', esT), '90\u00a0% de descuento')
})

test('point quantities format consistently for each locale', async () => {
  assert.equal(format.formatCompactPoints(500_000, 'en'), '500K')
  assert.equal(format.formatCompactPoints(2_500_000, 'en'), '2.5M')
  assert.equal(format.formatCompactPoints(2_500_000, 'de'), '2,5\u00a0Mio.')
  assert.equal(format.formatCompactPoints(500_000, 'de'), '500.000')
  assert.equal(format.formatCompactPoints(2_500_000, 'zh-CN'), '250 万')
  assert.equal(format.formatCompactPoints(20_000_000, 'zh-TW'), '2000 萬')
  assert.equal(format.formatCompactPoints(5_000_000, 'ja'), '500万')
  assert.equal(format.formatCompactPoints(5_000_000, 'ko'), '500만')

  const frT = makeTranslator(await catalogMessages('fr'))
  assert.equal(format.formatCompactPointsWithUnit(5_000_000, 'fr', frT), '5\u00a0M de points')
  const esT = makeTranslator(await catalogMessages('es'))
  assert.equal(format.formatCompactPointsWithUnit(20_000_000, 'es', esT), '20\u00a0M de puntos')
  const itT = makeTranslator(await catalogMessages('it'))
  assert.equal(format.formatCompactPointsWithUnit(5_000_000, 'it', itT), '5\u00a0Mln di punti')
})

test('Chinese and Japanese point quantities keep no space between CJK words', async () => {
  const zhT = makeTranslator(await catalogMessages('zh-CN'))
  assert.equal(format.formatCompactPointsWithUnit(2_500_000, 'zh-CN', zhT), '250 万积分')
  assert.equal(format.formatCompactPointsWithUnit(500_000, 'zh-CN', zhT), '50 万积分')
  assert.equal(format.formatCompactPointsPerMonth(2_500_000, 'zh-CN', zhT), '每月 250 万积分')
  const cover = 'Included points cover up to {p0} at standard rates; applies to top-ups too.'
  assert.equal(
    format.tightenCjkSpacing(zhT(cover, { p0: format.formatCompactPointsWithUnit(5_000_000, 'zh-CN', zhT) }), 'zh-CN'),
    '每月包含积分按标准费率最高可抵 500 万积分用量；充值积分同样享受折扣。'
  )
  const twT = makeTranslator(await catalogMessages('zh-TW'))
  assert.equal(format.formatCompactPointsWithUnit(20_000_000, 'zh-TW', twT), '2000 萬點數')
  const jaT = makeTranslator(await catalogMessages('ja'))
  assert.equal(format.formatCompactPointsWithUnit(5_000_000, 'ja', jaT), '500万ポイント')
  assert.equal(format.formatCompactPointsPerMonth(2_500_000, 'ja', jaT), '月 250万ポイント')
  assert.equal(
    format.tightenCjkSpacing(jaT(cover, { p0: format.formatCompactPointsWithUnit(5_000_000, 'ja', jaT) }), 'ja'),
    '付属ポイントで標準レート換算最大 500万ポイント分をカバー。追加チャージにも割引が適用されます。'
  )
  // Exact counts keep their space after the digits; Korean spacing and other languages are untouched.
  assert.equal(format.formatCompactPointsWithUnit(500_000, 'ko', makeTranslator(await catalogMessages('ko'))), '50만 포인트')
  assert.equal(format.tightenCjkSpacing('2,500,000 积分 / 月', 'zh-CN'), '2,500,000 积分 / 月')
  assert.equal(format.tightenCjkSpacing('Boost 模型 5 折', 'zh-CN'), 'Boost 模型 5 折')
  assert.equal(format.tightenCjkSpacing('万 积分', 'en'), '万 积分')
})

test('selecting Starter, Plus, Pro, or Max updates the allowance in the summary, policy card, and FAQ', async () => {
  for (const [tier, name, expected] of [
    ['starter', 'Starter', '250,000'],
    ['plus', 'Plus', '500,000'],
    ['pro', 'Pro', '2,500,000'],
    ['max', 'Max', '5,000,000'],
  ]) {
    const html = await renderPage({ state: { activeTier: tier } })
    assert.ok(html.includes(`${name} monthly allowance`), `${tier} hero label`)
    assert.ok(html.includes(`${expected}  pts / mo`) || html.includes(`${expected} pts / mo`), `${tier} hero allowance`)
    assert.ok(html.includes(`${name} plan points are added for each monthly allowance period.`), `${tier} policy card`)
    assert.ok(
      html.includes(`The ${name} monthly allowance (${expected} points) resets each month`),
      `${tier} FAQ allowance`
    )
  }
})

test('/cloud-pricing opens on Starter and no tier carries a Popular badge', async () => {
  const html = await renderPage()
  assert.ok(html.includes('Starter monthly allowance'), 'opens on Starter')
  assert.ok(!html.includes('Popular'), 'no Popular badge')
})

test('/cloud-pricing sells every Cloud plan with a Subscribe button, its quotas and its renewal terms', async () => {
  const html = await renderPage()
  for (const [name, price, points, flash, other] of [
    ['Starter', '$5', '250,000', '$50', '$5'],
    ['Plus', '$10', '500,000', '$100', '$10'],
    ['Pro', '$50', '2,500,000', '$500', '$50'],
    ['Max', '$100', '5,000,000', '$1,000', '$100'],
  ]) {
    const card = html.slice(html.indexOf(`aria-label="${name}"`))
    assert.ok(card.includes(`Subscribe to ${name}`), `${name}: Subscribe button`)
    assert.ok(
      card.includes(`Renews automatically at ${price}/month plus tax until you cancel.`),
      `${name}: monthly renewal terms`
    )
    assert.ok(card.includes(`${points}</strong> points / month`), `${name}: plan points`)
    assert.ok(
      card.includes(`${flash}</strong> of DeepSeek V4.1 Flash a month`),
      `${name}: Flash quota`
    )
    assert.ok(card.includes(`${other}</strong> of every other model a month`), `${name}: other models`)
  }
  assert.ok(html.includes('Billed monthly only'), 'Max is sold monthly only')
  assert.ok(!html.includes('Popular'), 'no Popular badge on the plan cards')
  const pro = html.slice(html.indexOf('aria-label="Pro"'), html.indexOf('aria-label="Max"'))
  assert.ok(pro.includes('$100</strong> of four more models a month'), 'Pro: four more models')
  const starter = html.slice(html.indexOf('aria-label="Starter"'), html.indexOf('aria-label="Plus"'))
  assert.ok(!starter.includes('of four more models'), 'Starter has no four-more quota')
  assert.ok(starter.includes('Sync starts at Plus'), 'Starter says Sync starts at Plus')
})

test('/cloud-pricing annual billing shows yearly prices and renewals, and keeps Max monthly', async () => {
  const html = await renderPage({ state: { billing: 'annual' } })
  for (const [name, perMonth, year] of [
    ['Starter', '$4', '$48'],
    ['Plus', '$8', '$96'],
    ['Pro', '$40', '$480'],
  ]) {
    const card = html.slice(html.indexOf(`aria-label="${name}"`))
    assert.ok(card.includes(`>${perMonth}</span>`), `${name}: ${perMonth} a month on annual billing`)
    assert.ok(card.includes(`Billed ${year}/year`), `${name}: billed yearly`)
    assert.ok(
      card.includes(`Renews automatically at ${year}/year plus tax until you cancel.`),
      `${name}: yearly renewal terms`
    )
  }
  const max = html.slice(html.indexOf('aria-label="Max"'))
  assert.ok(max.includes('Billed monthly only'), 'Max stays monthly')
  assert.ok(
    max.includes('Renews automatically at $100/month plus tax until you cancel.'),
    'Max renews monthly'
  )
})

test('/cloud-pricing tells a visitor in place when checkout does not open', async () => {
  const html = await renderPage({ state: { failedKey: 'pro_monthly' } })
  const pro = html.slice(html.indexOf('aria-label="Pro"'), html.indexOf('aria-label="Max"'))
  assert.ok(pro.includes('role="alert"'), 'the Pro card shows the failure')
  assert.ok(pro.includes('Could not open checkout. Please try again.'), 'failure says what to do')
  const plus = html.slice(html.indexOf('aria-label="Plus"'), html.indexOf('aria-label="Pro"'))
  assert.ok(!plus.includes('role="alert"'), 'other cards stay quiet')
})

test('/cloud-pricing lists 20 catalog rows until the visitor asks for all of them', async () => {
  const offerings = Array.from({ length: 25 }, (_, i) => ({
    ...SAMPLE_CATALOG.offerings[0],
    id: `language-models.sample.model-${i}`,
    title: `Sample Model ${i}`,
  }))
  const catalog = { ...SAMPLE_CATALOG, offerings }
  const rows = (html) => (ratesSection(html).match(/Sample Model \d+/g) ?? []).length
  const short = await renderPage({ state: { catalog } })
  assert.equal(rows(short), 20, 'first 20 rows')
  assert.ok(short.includes('Show all 25'), 'offers the rest')
  const all = await renderPage({ state: { catalog, showAll: true } })
  assert.equal(rows(all), 25, 'every row once asked')
  assert.ok(all.includes('Show fewer'), 'offers to fold them back')
})

test('localized German Cloud pricing translates rows, policy cards, Kimi promo, checkbox, and category search', async () => {
  const html = await renderPage({
    locale: 'de',
    state: {
      activeTier: 'pro',
      expandedId: 'language-models.moonshot.kimi-k3-1-pro',
    },
  })
  assert.ok(html.includes('Eingabe'), 'translates Input token label')
  assert.ok(html.includes('Ausgabe'), 'translates Output token label')
  assert.ok(!html.includes('/ 1M input'), 'no untranslated / 1M input')
  assert.ok(html.includes('+ 2 weitere Tarife'), 'translates + N more rates cleanly')
  assert.ok(!html.includes('höherer Satz'), 'no mistranslated höherer Satzs')
  assert.ok(html.includes('Monatliche Zurücksetzung'), 'translates Monthly reset')
  assert.ok(html.includes('Abonnement zuerst'), 'translates Subscription first')
  assert.ok(html.includes('Aufladungen bleiben'), 'translates Top-ups stay')
  assert.ok(
    html.includes('Eingabe-, Ausgabe- und Cache-Token werden getrennt berechnet.'),
    'translates Kimi K3.1 Pro description'
  )
  assert.ok(
    html.includes('Neu hinzugefügt — Moonshots neuestes Kimi-Modell.'),
    'translates Kimi K3.1 Pro promotion label'
  )
  assert.ok(html.includes('Nur kostenlose Dienste'), 'complete accessible free-services checkbox label')

  // Searching by translated German category labels finds their offerings.
  const audioHtml = await renderPage({
    locale: 'de',
    state: { search: 'Sprache & Audio' },
  })
  assert.ok(audioHtml.includes('Whisper'), 'Sprache & Audio matches speech-audio offering')
  assert.ok(
    !ratesSection(audioHtml).includes('DeepSeek V4 Pro'),
    'filters out other categories'
  )

  const searchHtml = await renderPage({
    locale: 'de',
    state: { search: 'Suche & Web' },
  })
  assert.ok(searchHtml.includes('Enconvo Web Search'), 'Suche & Web matches search-web offering')
})

test('mobile Cloud pricing rows put the price summary on a full-width second row, not in the 24px chevron column', async () => {
  const html = await renderPage({ state: { activeTier: 'max' } })
  assert.ok(
    html.includes('col-span-2 row-start-2 min-w-0 text-xs sm:col-span-1 sm:row-auto'),
    'price summary spans both mobile columns on row 2'
  )
  assert.ok(
    html.includes('col-start-2 row-start-1 mt-0.5 h-4 w-4 justify-self-end'),
    'chevron is explicitly placed in mobile column 2 row 1'
  )
})

test('S1 & Codex #23: /cloud-pricing shows monthly dollar quotas and list prices with no % off, Boost badges, or <s> tags', async () => {
  const expectedFlash = [
    ['starter', 'Starter', '$50', '$10', '$25', null],
    ['plus', 'Plus', '$100', '$20', '$50', null],
    ['pro', 'Pro', '$500', '$100', '$250', '$100'],
    ['max', 'Max', '$1,000', '$200', '$500', '$400'],
  ]
  for (const [tier, name, flashMonth, fiveH, week, fourMore] of expectedFlash) {
    const html = await renderPage({
      state: { activeTier: tier, expandedId: 'language-models.deepseek.deepseek-flash' },
    })
    assert.doesNotMatch(html, /%\s*off/i, `${tier}: must never show % off`)
    assert.doesNotMatch(html, /\bBoost\b/, `${tier}: must never show Boost badge/header`)
    assert.doesNotMatch(html, /<s[\s>]/i, `${tier}: must never render struck-through <s> price`)
    assert.ok(
      html.includes(`${name}: ${flashMonth}/month (up to ${fiveH} every 5 hours and ${week} a week)`),
      `${tier}: Flash row shows monthly quota and 5h/week windows`
    )
    assert.ok(
      html.includes('Welcome and top-up points run DeepSeek V4.1 Flash at 10× their value, with no 5-hour or weekly limit.'),
      `${tier}: expanded Flash row explains 10× own-point rate with no windows`
    )

    // The plan cards and their renewal terms name every plan's prices; only the catalog rows
    // follow the selected plan.
    const fourMoreExpanded = ratesSection(
      await renderPage({
        state: { activeTier: tier, expandedId: 'language-models.deepseek.deepseek-v4-pro' },
      })
    )
    if (fourMore) {
      assert.ok(
        fourMoreExpanded.includes(`${name}: ${fourMore}/month`),
        `${tier}: DeepSeek V4 Pro shows ${fourMore}/month quota`
      )
      assert.ok(
        fourMoreExpanded.includes(`On ${name}, your plan points cover up to ${fourMore}/month of this model.`),
        `${tier}: expanded DeepSeek V4 Pro explains plan quota`
      )
    } else {
      assert.ok(
        !fourMoreExpanded.includes('$100/month') || tier === 'plus',
        `${tier}: does not leak Pro/Max four-model quota on Starter`
      )
      assert.ok(
        !fourMoreExpanded.includes('$400/month'),
        `${tier}: does not leak Max four-model quota`
      )
      assert.ok(
        !fourMoreExpanded.includes('your plan points cover up to') ||
          !fourMoreExpanded.includes('of this model.'),
        `${tier}: expanded DeepSeek V4 Pro omits Pro/Max quota banner`
      )
    }
  }
})

test('Codex #26: cloudPlanQuotasFrom uses live catalog.planQuotas and falls back to defaults', () => {
  assert.deepEqual(planQuotasLib.cloudPlanQuotasFrom(null), planQuotasLib.DEFAULT_CLOUD_PLAN_QUOTAS)
  const live = planQuotasLib.cloudPlanQuotasFrom({
    planQuotas: {
      deepseekMultiplier: 0.2,
      boostModels: ['deepseek-v4-pro'],
      tiers: {
        starter: {
          tier: 'starter',
          allowancePoints: 250_000,
          deepseekMonthUsd: 25,
          deepseekFiveHourUsd: 5,
          deepseekWeekUsd: 12.5,
          boostMonthUsd: null,
          boostModels: [],
          otherMonthUsd: 5,
        },
      },
    },
  })
  assert.equal(live.starter.flash, 25)
  assert.equal(live.starter.fiveHours, 5)
  assert.equal(live.starter.week, 12.5)
  assert.equal(live.starter.fourMore, null)
  assert.equal(live.pro.flash, 500)
})

test('catalog copy keys are covered in all 11 catalogs and /cloud-pricing slice, and Boost never suggests speed', async () => {
  const map = JSON.parse(
    await readFile(new URL('../src/i18n/message-map.json', import.meta.url), 'utf8')
  )
  const slice = new Set(map['/cloud-pricing'])
  const allCopy = [
    ...copy.CATALOG_DESCRIPTIONS,
    ...copy.CATALOG_PROMOTION_LABELS,
    ...copy.CATALOG_UNITS,
  ]
  for (const key of allCopy) {
    assert.ok(slice.has(key), `/cloud-pricing slice includes ${JSON.stringify(key)}`)
  }
  for (const locale of OTHER_LOCALES) {
    const messages = await catalogMessages(locale)
    for (const key of allCopy) {
      assert.ok(Object.hasOwn(messages, key), `${locale} translates ${JSON.stringify(key)}`)
    }
    for (const [k, v] of Object.entries(messages)) {
      if (/boost/i.test(k)) {
        assert.ok(v.includes('Boost'), `${locale} keeps product name Boost in ${JSON.stringify(k)}`)
      }
      assert.doesNotMatch(
        v,
        /加速|加成|ブースト|부스트/,
        `${locale} has no speed wording in ${JSON.stringify(k)}`
      )
    }
  }
})

test('no file under src/ uses a Tailwind opacity modifier outside Tailwind 3 default 5-step scale', async () => {
  const valid = new Set(Array.from({ length: 21 }, (_, i) => String(i * 5)))
  const re =
    /\b(?:[a-z0-9[\]()_-]+:)*(?:bg|text|border|border-[trblxy]|ring|ring-offset|divide|outline|fill|stroke|from|via|to|decoration|accent|shadow|caret|placeholder)-(?:\[[^\]]+\]|[a-z0-9-]+)\/(\d+)\b/g
  async function walk(dir) {
    const out = []
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const next = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dir)
      if (entry.isDirectory()) out.push(...(await walk(next)))
      else if (/\.(tsx?|jsx?|css)$/.test(entry.name)) out.push(next)
    }
    return out
  }
  const files = await walk(new URL('../src/', import.meta.url))
  for (const file of files) {
    const text = await readFile(file, 'utf8')
    for (const match of text.matchAll(re)) {
      assert.ok(
        valid.has(match[1]),
        `${file.pathname}: invalid Tailwind opacity modifier ${match[0]}`
      )
    }
  }
})

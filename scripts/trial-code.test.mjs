import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

// Render the actual redemption page with isolated auth/router boundaries. No live
// code lookup, account write or Stripe call takes place during these checks.
async function page() {
  const url = new URL('../src/pages/redeem/[code].tsx', import.meta.url)
  const source = await readFile(url, 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2020 } })
  const translate = (source, values = {}) => source.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? `{${key}}`))
  const localeUrl = new URL('../src/i18n/locale.ts', import.meta.url)
  const localeOut = ts.transpileModule(await readFile(localeUrl, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2020 } }).outputText
  const localeMod = { exports: {} }
  new Function('require', 'module', 'exports', localeOut)(createRequire(localeUrl), localeMod, localeMod.exports)
  const mock = {
    '@/i18n/I18nText': { I18nText: ({ source, values }) => translate(source, values) },
    '@/i18n/locale': localeMod.exports,
    '@/i18n/server': { withI18nProps: fn => fn },
    '@/i18n/I18nProvider': { useI18n: () => ({ t: translate, locale: 'en' }) },
    'next/head': () => null,
    'next/link': ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children),
    'next/router': { useRouter: () => ({ query: {} }) },
    '@supabase/auth-helpers-nextjs': { createServerSupabaseClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) },
    '@/components/Footer': { Footer: () => null },
    '@/components/SiteNav': { SiteNav: () => null },
    '@/components/landing-styles': { metaLabel: '', primaryButton: '', secondaryButton: '' },
    '@/data/siteMetadata': { SITE_URL: 'https://www.enconvo.com' },
    '@/lib/auth-cookie': { authCookieOptions: {}, LEGACY_AUTH_COOKIE: 'sb-auth' },
    '@/lib/supabase': { supabase: {} },
    '@/lib/analytics': { trackEvent: () => {} },
    '@/lib/redeem-code': {
      CLOUD_TIER_NAMES: { plus: 'Plus', pro: 'Pro', max: 'Max' },
      LICENSES: {
        standard: { name: 'Standard', devices: '2 devices', updates: '1 year of free updates' },
        premium: { name: 'Premium', devices: 'Up to 3 devices', updates: 'Lifetime free updates' },
        teams: { name: 'Teams', devices: '1 per Seat', updates: 'Lifetime free updates' },
      },
    },
    '@/lib/trial-code': { normalizeTrialCode: value => value, formatTrialCode: value => value },
  }
  const module = { exports: {} }
  const require = createRequire(url)
  new Function('require', 'module', 'exports', outputText)(name => Object.hasOwn(mock, name) ? mock[name] : require(name), module, module.exports)
  return module.exports.default
}

test('no-card, original renewing and lifetime code pages show their own terms', async () => {
  const Page = await page()
  const props = { code: 'LOCAL-TEST-ONLY', kind: 'trial', status: 'available', trialDays: 30, priceUsd: 10, points: 500000, tier: 'standard', requiresCard: false }
  const direct = renderToStaticMarkup(React.createElement(Page, props))
  assert.match(direct, /500,000/)
  assert.match(direct, /30 days/)
  assert.match(direct, /No credit card required/)
  assert.match(direct, /Ends automatically. No charge./)
  assert.doesNotMatch(direct, /Stripe asks|\$10\/month/)
  const legacy = renderToStaticMarkup(React.createElement(Page, { ...props, requiresCard: true }))
  assert.match(legacy, /Stripe asks for a payment method/)
  assert.match(legacy, /\$10\/month/)
  const license = renderToStaticMarkup(React.createElement(Page, { ...props, kind: 'license', points: 50000 }))
  assert.match(license, /yours for life/)
  assert.doesNotMatch(license, /Stripe asks|trial points expire/)
})

test('a Teams License code page shows its Seats and the Team admin terms', async () => {
  const Page = await page()
  const props = { code: 'LOCAL-TEST-ONLY', kind: 'license', status: 'available', trialDays: 30, priceUsd: 10, points: 2500000, tier: 'teams', seats: 50, requiresCard: true }
  const teams = renderToStaticMarkup(React.createElement(Page, props))
  assert.match(teams, /Enconvo Teams, yours for life/)
  // The test I18nText fills text only, so the Seat count shows in the What you get list.
  assert.match(teams, /the Team admin of .* lifetime Seats/)
  assert.match(teams, /Seats<\/dt><dd[^>]*>50</)
  assert.match(teams, /Devices<\/dt><dd[^>]*>1 per Seat</)
  assert.match(teams, /2,500,000/)
  assert.match(teams, /Accounts that already manage a team or hold a Seat on one/)
  assert.doesNotMatch(teams, /already have this license or a higher one|Stripe asks|trial points expire/)
  const standard = renderToStaticMarkup(React.createElement(Page, { ...props, tier: 'standard', seats: 0, points: 50000 }))
  assert.match(standard, /Devices<\/dt><dd[^>]*>2 devices</)
  assert.doesNotMatch(standard, /Team admin|Seats/)
})

test('owned multi-use Redeem code renders owner name, uses left, and all refusal variants', async () => {
  const Page = await page()
  const baseOwned = {
    redeemKind: 'cloud',
    tier: 'plus',
    viewerState: 'ok',
    ownerName: 'Minh',
    maxUses: 10,
    usedCount: 3,
    remaining: 7,
    expiresAt: '2027-03-08T00:00:00Z',
    friendDiscountPercent: 10,
    currentPlan: null,
    redeemedAt: null,
    grantEndsAt: null,
  }
  const props = { code: 'K7Q2-M9XA-TR4P', kind: 'trial', status: 'available', trialDays: 30, priceUsd: 10, points: 500000, tier: 'standard', seats: 0, requiresCard: false, owned: baseOwned }
  const ok = renderToStaticMarkup(React.createElement(Page, props))
  assert.match(ok, /Minh sent you 1 month of Enconvo Plus/)
  assert.match(ok, /7 of 10 uses left/)
  assert.match(ok, /10% off your first purchase within 90 days/)
  const usedUp = renderToStaticMarkup(React.createElement(Page, { ...props, owned: { ...baseOwned, viewerState: 'used_up', usedCount: 10, remaining: 0, referrerCode: 'MINH2026', referrerLink: 'https://enconvo.com/i/MINH2026' } }))
  assert.match(usedUp, /All uses of this code have been claimed \(10 of 10\)/)
  assert.match(usedUp, /href="\/i\/MINH2026"/)
  const hasPlan = renderToStaticMarkup(React.createElement(Page, { ...props, owned: { ...baseOwned, viewerState: 'has_plan', currentPlan: 'pro', hasPaidCloud: false } }))
  assert.match(hasPlan, /already has Pro Cloud.*no use was spent/)
  // Codex R2 #22: active paid Cloud subscription gets a dedicated explanation instead of a misleading tier comparison.
  const hasPaidCloud = renderToStaticMarkup(React.createElement(Page, { ...props, owned: { ...baseOwned, tier: 'pro', viewerState: 'has_plan', currentPlan: 'plus', hasPaidCloud: true } }))
  assert.match(hasPaidCloud, /active paid Cloud subscription.*free Cloud month cannot be applied.*no use was spent/)
  const redeemed = renderToStaticMarkup(React.createElement(Page, { ...props, owned: { ...baseOwned, viewerState: 'redeemed', grantEndsAt: '2027-01-07T00:00:00Z' } }))
  assert.match(redeemed, /already redeemed this code/)
  const own = renderToStaticMarkup(React.createElement(Page, { ...props, owned: { ...baseOwned, viewerState: 'own' } }))
  assert.match(own, /your own Redeem code/)
  const expired = renderToStaticMarkup(React.createElement(Page, { ...props, owned: { ...baseOwned, viewerState: 'expired' } }))
  assert.match(expired, /expired on/)
  const disabled = renderToStaticMarkup(React.createElement(Page, { ...props, owned: { ...baseOwned, viewerState: 'disabled' } }))
  assert.match(disabled, /no longer active/)
})

test('a Cloud Redeem code of a year or of custom days says its own length, and a long one its monthly points', async () => {
  const Page = await page()
  const owned = { redeemKind: 'cloud', tier: 'plus', viewerState: 'ok', ownerName: 'Kane', maxUses: 1, usedCount: 0, remaining: 1, expiresAt: null, friendDiscountPercent: 0, currentPlan: null, redeemedAt: null, grantEndsAt: null }
  const props = { code: 'S9SY-TEST-0001', kind: 'trial', status: 'available', trialDays: 365, priceUsd: 10, points: 500000, tier: 'standard', seats: 0, requiresCard: false, owned }
  const year = renderToStaticMarkup(React.createElement(Page, props))
  assert.match(year, /Kane sent you 1 year of Enconvo Plus/)
  assert.match(year, /1 year of Plus Cloud with 500,000 AI points every month/)
  assert.doesNotMatch(year, /1 month|365 days of/)
  const redeemed = renderToStaticMarkup(React.createElement(Page, { ...props, owned: { ...owned, viewerState: 'redeemed', grantEndsAt: '2027-12-15T14:00:00Z' } }))
  assert.match(redeemed, /your Plus Cloud runs until/)
  assert.doesNotMatch(redeemed, /month runs until/)
  const days = renderToStaticMarkup(React.createElement(Page, { ...props, trialDays: 90, owned: { ...owned, ownerName: null } }))
  assert.match(days, /90 days of Enconvo Plus Cloud/)
  assert.match(days, /90 days of Plus Cloud with 500,000 AI points every month/)
  // A short code keeps one allowance and the days line; a 30-day code its month.
  const week = renderToStaticMarkup(React.createElement(Page, { ...props, trialDays: 7 }))
  assert.match(week, /Kane sent you 7 days of Enconvo Plus/)
  assert.match(week, /7 days of Plus Cloud with 500,000 AI points —/)
  const month = renderToStaticMarkup(React.createElement(Page, { ...props, trialDays: 30 }))
  assert.match(month, /Kane sent you 1 month of Enconvo Plus/)
})

test('the Cloud Redeem code length lines exist in every locale with intact placeholders', async () => {
  const keys = [
    '{p0} sent you {p1} of Enconvo {p2}',
    '{p0} of Enconvo {p1} Cloud',
    'Your {p0} of {p1} Cloud is ready',
    '{p0} AI points a month and {p1} Cloud features are active on your account until {p2}. No card, no renewal, no charge.',
    '{p0} of {p1} Cloud with {p2} AI points every month — no API keys needed',
    'You have already redeemed this code — your {p0} Cloud runs until {p1}. Each account can redeem a code once.',
    'Redeem {p0} of Enconvo {p1} Cloud',
  ]
  for (const locale of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'zh-CN', 'zh-TW']) {
    const messages = JSON.parse(await readFile(new URL(`../src/i18n/messages/${locale}.json`, import.meta.url), 'utf8'))
    for (const key of keys) {
      assert.equal(typeof messages[key], 'string', `${locale}: ${key}`)
      for (const p of key.match(/\{p\d\}/g)) assert.ok(messages[key].includes(p), `${locale}: ${p} in ${key}`)
    }
  }
})

test('Teams code terms exist in every locale with intact placeholders', async () => {
  const keys = [
    'This code makes your Enconvo account the Team admin of {p0} lifetime Seats, each one a Mac with Premium features, with {p1} Cloud points to share with your team.',
    "Nothing to pay and no card needed. The account you're signed in with becomes the Team admin, holds the first Seat and assigns the others by email in the Enconvo app. Accounts that already manage a team or hold a Seat on one can't redeem it.",
    '{p1} is now the Team admin of {p0} lifetime Seats and holds the first one, and {p2} Cloud points were added to its balance to share with your team. Open Enconvo on your Mac, sign in with this account, and assign the other Seats under Settings → Account → Teams.',
  ]
  const placeholders = text => (text.match(/\{\w+\}/g) ?? []).sort()
  for (const locale of ['zh-CN', 'zh-TW', 'ja', 'ko', 'es', 'de', 'fr', 'it', 'pt', 'nl', 'pl']) {
    const messages = JSON.parse(await readFile(new URL(`../src/i18n/messages/${locale}.json`, import.meta.url), 'utf8'))
    for (const key of keys) {
      assert.ok(messages[key], `${locale}: ${key}`)
      assert.deepEqual(placeholders(messages[key]), placeholders(key), `${locale}: ${key}`)
    }
  }
})

test('the Worker\'s Teams code refusals are translated in every locale and ship with the redeem page', async () => {
  const source = await readFile(new URL('../src/lib/redeem-code.ts', import.meta.url), 'utf8')
  const refusals = [
    "Your account already manages a team. A Teams code starts a new one, so redeem it with an account that isn't on a team.",
    "Your account has a Seat on another team. Ask that team's admin to unassign it, or redeem this code with an account that isn't on a team.",
  ]
  const map = JSON.parse(await readFile(new URL('../src/i18n/message-map.json', import.meta.url), 'utf8'))
  for (const refusal of refusals) {
    assert.ok(source.includes(JSON.stringify(refusal)), `redeem-code.ts names: ${refusal}`)
    assert.ok(map['/redeem/[code]'].includes(refusal), `message map: ${refusal}`)
  }
  for (const locale of ['zh-CN', 'zh-TW', 'ja', 'ko', 'es', 'de', 'fr', 'it', 'pt', 'nl', 'pl']) {
    const messages = JSON.parse(await readFile(new URL(`../src/i18n/messages/${locale}.json`, import.meta.url), 'utf8'))
    for (const refusal of refusals) assert.ok(messages[refusal], `${locale}: ${refusal}`)
  }
})

test('new trial terms exist in every locale with intact placeholders', async () => {
  const keys = [
    'Trial activated',
    'Your free month of Plus Cloud is ready',
    '{points} AI points and Plus Cloud features are on your account until {date}. No card, no renewal, no charge. Unused trial points expire then; your top-ups and lifetime license stay.',
    'Try Plus Cloud features with {points} AI points for {days} days. No credit card required. The trial ends automatically, with no renewal or charge.',
    'Ends automatically. No charge.',
    'No card required. Includes {points} AI points for {days} days from redemption. Unused trial points expire at the end; top-ups and lifetime licenses stay. One trial code per account; accounts with an active Cloud plan cannot redeem one.',
  ]
  const placeholders = text => (text.match(/\{\w+\}/g) ?? []).sort()
  for (const locale of ['zh-CN', 'zh-TW', 'ja', 'ko', 'es', 'de', 'fr', 'it', 'pt', 'nl', 'pl']) {
    const messages = JSON.parse(await readFile(new URL(`../src/i18n/messages/${locale}.json`, import.meta.url), 'utf8'))
    for (const key of keys) {
      assert.ok(messages[key], `${locale}: ${key}`)
      assert.deepEqual(placeholders(messages[key]), placeholders(key), `${locale}: ${key}`)
    }
  }
})

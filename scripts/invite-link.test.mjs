import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

// Invite links (/i/<code>) after the Invite and Affiliate merge (ADR 0277, ADR 0278): which codes
// the page takes, what it promises each side, and that an Affiliate's link starts their
// Affiliate journey. The Worker is a local fake; no account or api.enconvo.com route is touched.

async function loadTs(path, mocks = {}) {
  const url = new URL(path, import.meta.url)
  const { outputText } = ts.transpileModule(await readFile(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2020 },
  })
  const module = { exports: {} }
  const require = createRequire(url)
  new Function('require', 'module', 'exports', outputText)(
    name => (Object.hasOwn(mocks, name) ? mocks[name] : require(name)),
    module,
    module.exports
  )
  return module.exports
}

const workerApi = { workerPost: async () => ({ ok: false }), workerRequest: async () => ({ ok: false }), WORKER_API_ORIGIN: 'https://worker.test' }

async function inviteLib() {
  const codes = await loadTs('../src/lib/codes.ts')
  return loadTs('../src/lib/invite.ts', { '@/lib/codes': codes, '@/lib/worker-api': workerApi })
}

test('an Invite link takes Invite codes as before and any Affiliate code the Worker resolves', async () => {
  const { normalizeInviteCode } = await inviteLib()
  assert.equal(normalizeInviteCode(' ab2c-de3f '), 'ab2c-de3f')
  assert.equal(normalizeInviteCode('https://enconvo.com/i/AB2CDE3F?x=1'), 'AB2CDE3F')
  assert.equal(normalizeInviteCode('KEN-MOO'), 'KEN-MOO')
  assert.equal(normalizeInviteCode('Ken_Moo'), 'Ken_Moo')
  assert.equal(normalizeInviteCode('a-very-long-affiliate-code-2026'), 'a-very-long-affiliate-code-2026')
  assert.equal(normalizeInviteCode('x'.repeat(64)), 'x'.repeat(64))
  assert.equal(normalizeInviteCode('x'.repeat(65)), '')
  assert.equal(normalizeInviteCode('_leading'), '')
  assert.equal(normalizeInviteCode('bad code!'), '')
  assert.equal(normalizeInviteCode(42), '')
})

async function invitePage(codeInfo, router) {
  const invite = await inviteLib()
  const journey = await loadTs('../src/lib/affiliate-journey.ts', { './worker-api': workerApi })
  const translate = (source, values = {}) => String(source).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? `{${key}}`))
  const lifetimePricing = await loadTs('../src/lib/lifetime-pricing.ts')
  const stripePrices = await loadTs('../src/lib/stripe-prices.ts', { './lifetime-pricing': lifetimePricing })
  return loadTs('../src/pages/i/[code].tsx', {
    '@/i18n/I18nText': { I18nText: ({ source, values }) => translate(source, Object.fromEntries(Object.entries(values ?? {}).map(([k, v]) => [k, typeof v === 'object' ? renderToStaticMarkup(v) : v]))) },
    '@/i18n/locale': { localizePath: path => path, openGraphLocales: { en: 'en_US', pl: 'pl_PL' } },
    '@/i18n/server': { withI18nProps: fn => fn },
    '@/i18n/I18nProvider': { useI18n: () => ({ t: translate, locale: 'en' }) },
    'next/head': () => null,
    'next/image': () => null,
    'next/link': ({ href, children }) => React.createElement('a', { href }, children),
    'next/router': { useRouter: () => router },
    '@supabase/auth-helpers-nextjs': { createServerSupabaseClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) },
    'lucide-react': { ArrowRight: () => null, Check: () => null, Copy: () => null },
    '@/components/Footer': { Footer: () => null },
    '@/components/ByVisitorOs': await loadTs('../src/components/ByVisitorOs.tsx'),
    '@/lib/desktop-downloads': await loadTs('../src/lib/desktop-downloads.ts'),
    '@/components/PlatformIcons': await loadTs('../src/components/PlatformIcons.tsx'),
    '@/components/SiteNav': { SiteNav: () => null },
    '@/components/InviteRedeemMessage': { InviteRedeemMessage: () => null },
    '@/data/iphoneApp': { IPHONE_APP_TESTFLIGHT_URL: 'https://testflight.test' },
    '@/data/siteMetadata': { SITE_URL: 'https://www.enconvo.com' },
    '@/lib/analytics': { trackEvent: () => {} },
    '@/lib/auth-cookie': { authCookieOptions: {}, LEGACY_AUTH_COOKIE: 'sb-auth' },
    '@/lib/lifetime-pricing': lifetimePricing,
    '@/lib/stripe-prices': stripePrices,
    '@/lib/supabase': { supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } },
    '@/lib/invite-auto-redeem': { useInviteRedeemed: () => {} },
    '@/lib/affiliate-journey': journey,
    '@/lib/cookie-consent': { hasConsent: () => true, onCookieConsentChange: () => () => {} },
    '@/lib/invite': { ...invite, fetchInviteCode: async () => ({ ok: true, data: codeInfo }), getLastRedeemOutcome: () => null },
  })
}

const base = { valid: true, reward_points: 0, reward_usd: 0, friend_discount_percent: 10, window_days: 90 }

async function serverProps(module, code) {
  const headers = {}
  const result = await module.getServerSideProps({ params: { code }, res: { setHeader: (name, value) => (headers[name] = value) } })
  return { props: result.props, headers }
}

test("an Affiliate's link greets with the 10% friend discount and starts their Affiliate journey", async () => {
  const router = { isReady: true, pathname: '/i/[code]', query: { code: 'ken_moo' }, replace: async () => true }
  const module = await invitePage({ ...base, code: '', tier: 'affiliate', affiliate_code: 'ken_moo', referrer_name: 'Minh' }, router)
  const { props, headers } = await serverProps(module, 'Ken_Moo')
  // The code goes to the Worker as typed; the Worker resolves its case and dashes.
  assert.equal(props.code, 'Ken_Moo')
  assert.equal(props.status, 'valid')
  assert.equal(props.affiliateVia, 'ken_moo')
  assert.equal(props.friendDiscountPercent, 10)
  assert.equal(props.referrerName, 'Minh')
  assert.match(headers['Set-Cookie'], /^enconvo_invite=Ken_Moo;/)
  const html = renderToStaticMarkup(React.createElement(module.default, props))
  assert.match(html, /Minh invited you to Enconvo — get 10% off your first purchase/)
  assert.match(html, /Your friend prices/)
  assert.doesNotMatch(html, /250,000 Cloud points|free Cloud points/i)
})

test('a paid visitor sees the paid-account variant without first-purchase discount prices', async () => {
  const router = { isReady: true, pathname: '/i/[code]', query: { code: 'AB2CDE3F' }, replace: async () => true }
  const module = await invitePage({ ...base, code: 'AB2CDE3F', tier: 'affiliate', affiliate_code: 'ab2cde3f', referrer_name: 'Minh', already_paid: true, can_upgrade: true }, router)
  const { props } = await serverProps(module, 'AB2CDE3F')
  assert.equal(props.alreadyPaid, true)
  assert.equal(props.canUpgrade, true)
  const html = renderToStaticMarkup(React.createElement(module.default, props))
  assert.match(html, /You already have Enconvo — the friend discount is for a first purchase/)
  assert.match(html, /See upgrade options/)
  assert.doesNotMatch(html, /Your friend prices/)
})

test("an Affiliate code from an Affiliate who isn't approved starts no journey", async () => {
  const router = { isReady: true, pathname: '/i/[code]', query: { code: 'ken_moo' }, replace: async () => true }
  const module = await invitePage({ ...base, code: '', tier: 'invite', affiliate_code: null }, router)
  const { props } = await serverProps(module, 'ken_moo')
  assert.equal(props.affiliateVia, null)
  assert.equal(props.status, 'valid')
})

test('two codes that differ only by a dash stay apart, and a click is sent as typed only with a token', async () => {
  const invite = await inviteLib()
  assert.notEqual(invite.normalizeInviteCode('ken-moo'), invite.normalizeInviteCode('kenmoo'))
  const workerApiModule = await loadTs('../src/lib/worker-api.ts')
  const codes = await loadTs('../src/lib/codes.ts')
  const live = await loadTs('../src/lib/invite.ts', { '@/lib/codes': codes, '@/lib/worker-api': workerApiModule })
  const realFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ code: 200, data: { recorded: true } })) }
  try {
    await live.recordInviteClick('', '8w5x-95uu')
    assert.equal(calls.length, 0)
    await live.recordInviteClick('token', '8w5x-95uu')
    globalThis.fetch = async () => { throw new Error('offline') }
    await live.recordInviteClick('token', 'Yong531315')
  } finally {
    globalThis.fetch = realFetch
  }
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.enconvo.com/api/invite/click')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.accessToken, 'token')
  assert.deepEqual(JSON.parse(calls[0].init.body), { code: '8w5x-95uu' })
})

test('the website shares the same /i/ link as the apps', async () => {
  const journey = await loadTs('../src/lib/affiliate-journey.ts', { './worker-api': workerApi })
  const program = await loadTs('../src/lib/affiliate-program.ts', { '@/lib/worker-api': workerApi, '@/lib/affiliate-journey': journey })
  assert.equal(program.referralLink('ken_moo'), 'https://enconvo.com/i/ken_moo')
  assert.equal(program.referralLink('ken_moo', 'youtube'), 'https://enconvo.com/i/ken_moo?sub=youtube')
  assert.equal(program.affiliateLink('ken_moo'), 'https://enconvo.com/?via=ken_moo')
})

test('invite refusal reasons map to translatable website strings and fall back to Worker text', async () => {
  const { inviteRefusalMessage, describeRedeemOutcome, canShowRedeemForm } = await inviteLib()
  assert.equal(canShowRedeemForm({ redeemed: false, can_redeem: true, can_redeem_for_upgrade: false }), true)
  assert.equal(canShowRedeemForm({ redeemed: false, can_redeem: false, can_redeem_for_upgrade: true }), true)
  assert.equal(canShowRedeemForm({ redeemed: true, can_redeem: false, can_redeem_for_upgrade: true, can_enter_code: true }), true)
  assert.equal(canShowRedeemForm({ redeemed: true, can_redeem: false, can_redeem_for_upgrade: true }), false)
  assert.equal(canShowRedeemForm({ redeemed: false, can_redeem: false, can_redeem_for_upgrade: false }), false)
  assert.equal(
    inviteRefusalMessage({ reason: 'top_plan', message: 'raw' }),
    'Referral codes work for a first purchase or an upgrade, and this account already has the top plan.'
  )
  assert.equal(
    inviteRefusalMessage({ reason: 'already_has_tier', message: 'raw' }),
    'Your account already has this plan or a higher one.'
  )
  assert.equal(
    inviteRefusalMessage({ reason: 'own_code', message: 'raw' }),
    "You can't use your own code."
  )
  assert.equal(
    inviteRefusalMessage({ reason: 'first_purchase_only', message: 'raw' }),
    "This account has already bought Enconvo, so a friend's invite no longer applies."
  )
  assert.equal(
    inviteRefusalMessage({ reason: 'email_not_eligible', message: 'an alias of an address' }),
    "Referral codes can't be used with an alias of an address that already has an account. Sign in with the email you use every day."
  )
  assert.equal(inviteRefusalMessage({ reason: 'custom_unknown', message: 'Custom server text.' }), 'Custom server text.')
  const retryable = describeRedeemOutcome({ ok: false, status: 503, reason: 'unavailable', message: 'Temporarily busy.', terminal: false, code: 'AB2CDE3F' })
  assert.equal(retryable.body, 'Temporarily busy.')
  assert.equal(retryable.retryNote, "We'll try again the next time you sign in.")
  const zeroReward = describeRedeemOutcome({
    ok: true, status: 200, code: 'KENMOO',
    data: { redeemed: true, qualified: false, reward_points: 0, reward_usd: 0, inviter: 'ke***@enconvo.com', for_upgrade: true },
  })
  assert.equal(zeroReward.title, 'Referral code saved')
  assert.equal(zeroReward.body, 'Your code is saved and counts when you upgrade to a higher plan.')
  assert.ok(!zeroReward.body.includes('0'))
})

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
  const journey = await loadTs('../src/lib/affiliate-journey.ts', { './worker-api': workerApi })
  return loadTs('../src/lib/invite.ts', { '@/lib/codes': codes, '@/lib/worker-api': workerApi, '@/lib/affiliate-journey': journey })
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
  assert.match(headers['Set-Cookie'], /^enconvo_invite=Ken_Moo\|\d+;/)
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
  const journey = await loadTs('../src/lib/affiliate-journey.ts', { './worker-api': workerApiModule })
  const live = await loadTs('../src/lib/invite.ts', { '@/lib/codes': codes, '@/lib/worker-api': workerApiModule, '@/lib/affiliate-journey': journey })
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

test('B2 + M8: website referral friend helpers match real Worker FriendSummaryEntry payloads and keep Redeem code entry open', async () => {
  const {
    filterReferralFriends,
    formatFriendEventDelta,
    formatReferralPlan,
    FRIEND_EVENT_LABEL,
    canAcceptReferralCode,
    canShowRedeemForm,
  } = await inviteLib()

  // Fixture mirroring `w2/src/util/referral_summary.ts` FriendSummaryEntry + FriendTimelineEvent.
  const workerFriends = [
    {
      id: 'f_0_1', email: 'al***@example.test', initial: 'A', status: 'on_hold',
      joined_at: '2026-12-01T00:00:00Z', last_activity_at: '2026-12-02T00:00:00Z',
      window_ends_at: null, hold_ends_at: '2027-01-01T00:00:00Z', hold_days_total: 30, hold_days_left: 22,
      earned_cents: 0, earned_points: 0, pending_cents: 1000, pending_points: 500_000, plan: 'standard',
      via_redeem_code: false,
      events: [
        { type: 'signed_up', at: '2026-12-01T00:00:00Z' },
        { type: 'purchased', at: '2026-12-02T00:00:00Z', plan: 'standard', base_cents: 5000, reward_cents: 1000, reward_points: 500_000 },
      ],
    },
    {
      id: 'f_1_2', email: 'bo***@example.test', initial: 'B', status: 'pending_payment',
      joined_at: '2026-12-03T00:00:00Z', last_activity_at: '2026-12-03T00:00:00Z',
      window_ends_at: '2027-03-03T00:00:00Z', hold_ends_at: null, hold_days_total: null, hold_days_left: null,
      earned_cents: 0, earned_points: 0, pending_cents: 0, pending_points: 0, plan: null,
      via_redeem_code: false,
      events: [{ type: 'signed_up', at: '2026-12-03T00:00:00Z' }],
    },
    {
      id: 'f_2_3', email: 'ch***@example.test', initial: 'C', status: 'redeemed_code',
      joined_at: '2026-12-04T00:00:00Z', last_activity_at: '2026-12-04T00:00:00Z',
      window_ends_at: '2027-03-04T00:00:00Z', hold_ends_at: null, hold_days_total: null, hold_days_left: null,
      earned_cents: 0, earned_points: 0, pending_cents: 0, pending_points: 0, plan: 'pro',
      via_redeem_code: true,
      events: [{ type: 'redeemed_code', at: '2026-12-04T00:00:00Z', plan: 'pro', code: 'PRO1-2345-6789' }],
    },
    {
      id: 'f_3_4', email: 'da***@example.test', initial: 'D', status: 'released',
      joined_at: '2026-12-05T00:00:00Z', last_activity_at: '2026-12-05T00:00:00Z',
      window_ends_at: null, hold_ends_at: null, hold_days_total: null, hold_days_left: null,
      earned_cents: 200, earned_points: 100_000, pending_cents: 0, pending_points: 0, plan: 'monthly',
      via_redeem_code: false,
      events: [{ type: 'released', at: '2026-12-05T00:00:00Z', plan: 'monthly', reward_cents: 200, reward_points: 100_000, method: 'points' }],
    },
  ]

  assert.deepEqual(filterReferralFriends(workerFriends, 'paid').map(f => f.id), ['f_0_1', 'f_3_4'])
  assert.deepEqual(filterReferralFriends(workerFriends, 'unpaid').map(f => f.id), ['f_1_2', 'f_2_3'])
  assert.equal(FRIEND_EVENT_LABEL.signed_up, 'Signed up')
  assert.equal(FRIEND_EVENT_LABEL.redeemed_code, 'Redeemed code')
  assert.equal(formatReferralPlan('pro_monthly'), 'Pro Monthly')
  // Signed-up event has no reward_cents/reward_points -> null (never "$NaN").
  assert.equal(formatFriendEventDelta(workerFriends[0].events[0], true, 'en-US'), null)
  assert.equal(formatFriendEventDelta(workerFriends[0].events[1], true, 'en-US'), '+500,000 pts')
  assert.equal(formatFriendEventDelta(workerFriends[0].events[1], false, 'en-US'), '+$10')

  // M8: already-referred or top-plan accounts still see the Redeem code input when `can_enter_redeem_code` is true.
  assert.equal(canShowRedeemForm({ redeemed: true, can_redeem: false, can_redeem_for_upgrade: false, can_enter_redeem_code: true }), true)
  assert.equal(canAcceptReferralCode({ redeemed: true, can_redeem: false, can_redeem_for_upgrade: false }), false)
})

test('m3: opening your own referral link renders the own-link notice without Friend discount prices', async () => {
  const router = { isReady: true, pathname: '/i/[code]', query: { code: 'AB2CDE3F' }, replace: async () => true }
  const module = await invitePage({ ...base, code: 'AB2CDE3F', tier: 'affiliate', affiliate_code: 'ab2cde3f', referrer_name: 'Alice', is_own: true }, router)
  const { props } = await serverProps(module, 'AB2CDE3F')
  assert.equal(props.isOwn, true)
  const html = renderToStaticMarkup(React.createElement(module.default, props))
  assert.match(html, /This is your own referral link/)
  assert.doesNotMatch(html, /Your friend prices/)
})

test('M4 + M9: website affiliate-discount refuses unrestricted coupon creation and limits recurring promo preference to Cloud plans', async () => {
  const lifetimePricing = await loadTs('../src/lib/lifetime-pricing.ts')
  const stripePrices = await loadTs('../src/lib/stripe-prices.ts', { './lifetime-pricing': lifetimePricing })
  const discount = await loadTs('../src/lib/affiliate-discount.ts', {
    './lifetime-pricing': lifetimePricing,
    './stripe-prices': stripePrices,
  })

  // M9: on a one-time Lifetime plan (`standard`), 10% Friend ($5 off) beats a 5% recurring promo ($2.50 off).
  const recurringPromo = { discounts: [{ promotion_code: 'promo_1' }], off: 250, recurring: true, source: 'promo' }
  const friend = { discounts: [{ coupon: 'FRIEND_REFERRAL_10PCT' }], off: 500, source: 'friend', percent: 10 }
  assert.equal(discount.pickBestReferralQuote(recurringPromo, friend, 'standard'), friend)
  // On a Cloud subscription (`monthly`), the recurring promo still wins.
  assert.equal(discount.pickBestReferralQuote(recurringPromo, friend, 'monthly'), recurringPromo)

  // M4: failing one price lookup must NOT create an unrestricted coupon without `applies_to.products`.
  let created = false
  let priceCall = 0
  const brokenStripe = {
    coupons: {
      retrieve: async () => { throw Object.assign(new Error('missing'), { statusCode: 404 }) },
      create: async () => { created = true; return {} },
    },
    prices: {
      retrieve: async () => {
        priceCall += 1
        if (priceCall === 2) throw new Error('network error')
        return { product: `prod_${priceCall}` }
      },
    },
  }
  assert.equal(await discount.ensureFriendDiscountCoupon(brokenStripe, 10), null)
  assert.equal(created, false)

  // Codex #4: malformed existing coupon (wrong duration or partial product set) is deleted & recreated cleanly.
  let stored = { id: 'FRIEND_REFERRAL_10PCT', valid: true, percent_off: 10, duration: 'forever', applies_to: { products: ['prod_partial'] } }
  let deleted = false
  let createdParams = null
  const healingStripe = {
    coupons: {
      retrieve: async () => {
        if (!stored) throw Object.assign(new Error('missing'), { statusCode: 404 })
        return stored
      },
      del: async () => { deleted = true; stored = null; return { deleted: true } },
      create: async (params) => { createdParams = params; stored = { ...params, valid: true }; return stored },
    },
    prices: {
      retrieve: async (pid) => ({ id: pid, product: `prod_${pid}` }),
    },
  }
  assert.equal(await discount.ensureFriendDiscountCoupon(healingStripe, 10), 'FRIEND_REFERRAL_10PCT')
  assert.equal(deleted, true)
  assert.equal(createdParams.duration, 'once')
  assert.equal(createdParams.applies_to.products.length, 9)
})

test('Codex #19 + #26: /i/[code] does not promise 10% off against old Worker f2647a4 and cookie lasts 90 days', async () => {
  const journey = await loadTs('../src/lib/affiliate-journey.ts', { './worker-api': workerApi })
  const inviteLib = await loadTs('../src/lib/invite.ts', { '@/lib/worker-api': {}, '@/lib/affiliate-journey': journey })
  // Codex #26: 90-day attribution cookie lifetime.
  assert.equal(inviteLib.INVITE_COOKIE_MAX_AGE, 90 * 24 * 60 * 60)
  assert.match(inviteLib.inviteCookieHeader('AB2CDE3F', true, 1700000000000), /enconvo_invite=AB2CDE3F\|1700000000000;.*Max-Age=7776000/)
  assert.deepEqual(inviteLib.parseInviteCookieValue('AB2CDE3F|1700000000000'), { code: 'AB2CDE3F', visitedAt: 1700000000000 })
  assert.deepEqual(inviteLib.parseInviteCookieValue('AB2CDE3F'), { code: 'AB2CDE3F', visitedAt: null })

  // Codex #19: old Worker `f2647a4` omits `friend_discount_percent` -> must NOT promise 10% off.
  const oldWorkerResult = { ok: true, data: { redeemed: true, qualified: false, reward_points: 0, reward_usd: 0, inviter: 'a***@x.com' } }
  const outcome = inviteLib.describeRedeemOutcome(oldWorkerResult)
  assert.doesNotMatch(outcome.body, /10%/)

  const router = { isReady: true, pathname: '/i/[code]', query: { code: 'AB2CDE3F' }, replace: async () => true }
  const oldPayload = { code: 'AB2CDE3F', valid: true, reward_points: 0, reward_usd: 0, tier: 'invite', affiliate_code: null }
  const module = await invitePage(oldPayload, router)
  const { props } = await serverProps(module, 'AB2CDE3F')
  assert.equal(props.friendDiscountPercent, 0)
  const html = renderToStaticMarkup(React.createElement(module.default, props))
  assert.doesNotMatch(html, /Your friend prices/)
  assert.doesNotMatch(html, /10% off your first/)
})

test('Codex R2 #17: per-plan pricing picks the exact winning offer per tier, matching Checkout', async () => {
  const { resolvePlanPricingOffer } = await loadTs('../src/lib/affiliate-offer.ts')
  const friend10 = {
    code: '', kind: 'friend', percentOff: 10, amountOff: null, duration: 'once', months: null,
    plans: ['Standard', 'Premium', 'Teams', 'Plus', 'Pro', 'Max'], allPlans: true, cloud: true, minimum: null,
  }

  // 1. Fixed $10 promo vs 10% Friend: promo wins on Standard ($69 -> $10 > $6.90), Friend wins on Premium ($149 -> $14.90 > $10) and Teams base ($179 -> $17.90 > $10)!
  const fixed10 = {
    code: 'TENOFF', kind: 'promo', percentOff: null, amountOff: 1000, duration: 'once', months: null,
    plans: ['Standard', 'Premium', 'Teams', 'Plus', 'Pro', 'Max'], allPlans: true, cloud: true, minimum: null,
  }
  const combinedFixed = { ...fixed10, candidates: { promo: fixed10, friend: friend10 } }
  assert.deepEqual(
    resolvePlanPricingOffer(combinedFixed, { label: 'Standard', isCloud: false, listCents: 6900, eligibleBaseCents: 6900, salePercentOff: 0 }),
    { source: 'promo', offCents: 1000, finalCents: 5900, percentOff: null, amountOff: 1000, code: 'TENOFF', recurring: false }
  )
  assert.deepEqual(
    resolvePlanPricingOffer(combinedFixed, { label: 'Premium', isCloud: false, listCents: 14900, eligibleBaseCents: 14900, salePercentOff: 0 }),
    { source: 'friend', offCents: 1490, finalCents: 13410, percentOff: 10, amountOff: null, code: null, recurring: false }
  )
  // Teams with 2 extra seats ($179 base + $60 seats = $239 list): Friend applies ONLY to $179 base ($17.90 off -> $221.10)!
  assert.deepEqual(
    resolvePlanPricingOffer(combinedFixed, { label: 'Teams', isCloud: false, listCents: 23900, eligibleBaseCents: 17900, salePercentOff: 0 }),
    { source: 'friend', offCents: 1790, finalCents: 22110, percentOff: 10, amountOff: null, code: null, recurring: false }
  )

  // 2. Cloud-only recurring 5% promo vs 10% Friend: recurring promo wins on Cloud, Friend wins on Lifetime!
  const cloudRecurring5 = {
    code: 'CLOUD5', kind: 'promo', percentOff: 5, amountOff: null, duration: 'forever', months: null,
    plans: ['Plus', 'Pro', 'Max'], allPlans: false, cloud: true, minimum: null,
  }
  const combinedCloud = { ...cloudRecurring5, candidates: { promo: cloudRecurring5, friend: friend10 } }
  assert.deepEqual(
    resolvePlanPricingOffer(combinedCloud, { label: 'Pro', isCloud: true, listCents: 5000, eligibleBaseCents: 5000, salePercentOff: 0 }),
    { source: 'promo', offCents: 250, finalCents: 4750, percentOff: 5, amountOff: null, code: 'CLOUD5', recurring: true }
  )
  assert.deepEqual(
    resolvePlanPricingOffer(combinedCloud, { label: 'Standard', isCloud: false, listCents: 6900, eligibleBaseCents: 6900, salePercentOff: 0 }),
    { source: 'friend', offCents: 690, finalCents: 6210, percentOff: 10, amountOff: null, code: null, recurring: false }
  )

  // 3. Running 5% sale vs 10% Friend: larger Friend discount beats sale; 20% sale beats 10% Friend!
  assert.equal(
    resolvePlanPricingOffer(friend10, { label: 'Standard', isCloud: false, listCents: 6900, eligibleBaseCents: 6900, salePercentOff: 5 })?.source,
    'friend'
  )
  assert.equal(
    resolvePlanPricingOffer(friend10, { label: 'Standard', isCloud: false, listCents: 6900, eligibleBaseCents: 6900, salePercentOff: 20 })?.source,
    'sale'
  )
})

test('Codex R3 #11: product-scoped Teams+seat coupons, exact line quantities, and comparison table match Checkout', async () => {
  const lifetimePricing = await loadTs('../src/lib/lifetime-pricing.ts')
  const stripePrices = await loadTs('../src/lib/stripe-prices.ts', { './lifetime-pricing': lifetimePricing })
  const discount = await loadTs('../src/lib/affiliate-discount.ts', {
    './lifetime-pricing': lifetimePricing,
    './stripe-prices': stripePrices,
  })
  const offerLib = await loadTs('../src/lib/affiliate-offer.ts')

  const now = Date.parse('2026-12-10T00:00:00Z')
  const lt = lifetimePricing.lifetimePrices(now)
  const productByPrice = {
    [lt.standard.id]: 'prod_standard',
    [lt.premium.id]: 'prod_premium',
    [lt.teams.id]: 'prod_teams',
    [lt.teams_seat.id]: 'prod_teams_seat',
  }
  const makeStripe = (appliesToProducts) => ({
    promotionCodes: {
      list: async ({ code }) => ({
        data: [
          {
            id: `promo_${code}`,
            code,
            active: true,
            customer: null,
            expires_at: null,
            max_redemptions: null,
            times_redeemed: 0,
            restrictions: { minimum_amount: null, minimum_amount_currency: null },
            coupon: {
              valid: true,
              percent_off: 20,
              amount_off: null,
              currency: 'usd',
              duration: 'once',
              duration_in_months: null,
              applies_to: appliesToProducts ? { products: appliesToProducts } : undefined,
            },
          },
        ],
      }),
    },
    prices: {
      retrieve: async (pid) => ({
        id: pid,
        currency: 'usd',
        unit_amount:
          pid === lt.teams.id
            ? lt.teams.cents
            : pid === lt.teams_seat.id
            ? lt.teams_seat.cents
            : 1000,
        product: productByPrice[pid] ?? `prod_${pid}`,
      }),
    },
  })

  // 1. Promo restricted to Teams + extra seats covers BOTH line items at Checkout and on the pricing card.
  const stripeTeamsAndSeat = makeStripe(['prod_teams', 'prod_teams_seat'])
  const offerBoth = await discount.affiliateOffer(stripeTeamsAndSeat, 'TEAMS20', now)
  assert.equal(offerBoth.allPlans, false)
  assert.equal(offerBoth.coversTeamsSeats, true)
  assert.deepEqual(offerBoth.plans, ['Teams'])

  const extraSeats = 4 // 4 extra seats × $25 = $100 extra on top of $159 base = $259
  const teamsLines = [
    { unitCents: lt.teams.cents, quantity: 1 },
    { unitCents: lt.teams_seat.cents, quantity: extraSeats, isTeamsSeat: true },
  ]
  const checkoutQuoteBoth = await discount.affiliateDiscountQuote(
    stripeTeamsAndSeat,
    'TEAMS20',
    [
      { price: lt.teams.id, quantity: 1 },
      { price: lt.teams_seat.id, quantity: extraSeats },
    ],
    now
  )
  const cardQuoteBoth = offerLib.resolvePlanPricingOffer(offerBoth, {
    label: 'Teams',
    isCloud: false,
    lines: teamsLines,
    salePercentOff: 0,
  })
  assert.equal(cardQuoteBoth.offCents, checkoutQuoteBoth.off)
  assert.equal(cardQuoteBoth.offCents, Math.round((lt.teams.cents + extraSeats * lt.teams_seat.cents) * 0.2))

  // 2. Promo restricted to Teams base ONLY discounts base only, matching Checkout.
  const stripeTeamsOnly = makeStripe(['prod_teams'])
  const offerBaseOnly = await discount.affiliateOffer(stripeTeamsOnly, 'BASE20', now)
  assert.equal(offerBaseOnly.coversTeamsSeats, false)
  const checkoutQuoteBaseOnly = await discount.affiliateDiscountQuote(
    stripeTeamsOnly,
    'BASE20',
    [
      { price: lt.teams.id, quantity: 1 },
      { price: lt.teams_seat.id, quantity: extraSeats },
    ],
    now
  )
  const cardQuoteBaseOnly = offerLib.resolvePlanPricingOffer(offerBaseOnly, {
    label: 'Teams',
    isCloud: false,
    lines: teamsLines,
    salePercentOff: 0,
  })
  assert.equal(cardQuoteBaseOnly.offCents, checkoutQuoteBaseOnly.off)
  assert.equal(cardQuoteBaseOnly.offCents, Math.round(lt.teams.cents * 0.2))

  // 3. Friend discount strictly applies to Teams base line, never extra seats.
  const friend10 = {
    code: '', kind: 'friend', percentOff: 10, amountOff: null, duration: 'once', months: null,
    plans: ['Standard', 'Premium', 'Teams', 'Plus', 'Pro', 'Max'], allPlans: true, cloud: true, minimum: null,
  }
  const friendTeams = offerLib.resolvePlanPricingOffer(friend10, {
    label: 'Teams',
    isCloud: false,
    lines: teamsLines,
    salePercentOff: 0,
  })
  assert.equal(friendTeams.offCents, Math.round(lt.teams.cents * 0.1))

  // 4. PlanComparison's `planPrice` reflects the same referred offer as the plan cards (not sale-only).
  const cssProxy = new Proxy({}, { get: (_, prop) => String(prop) })
  const pricingMod = await loadTs('../src/components/Pricing.tsx', {
    '@/i18n/I18nText': { I18nText: () => null },
    '@/i18n/I18nProvider': { useI18n: () => ({ t: s => s, locale: 'en' }) },
    '@/i18n/locale': { countKey: () => 'other' },
    '@/images/hero-aurora-bloom.webp': { src: '', width: 1, height: 1 },
    '@/styles/Home.module.css': cssProxy,
    '@/styles/PlanComparison.module.css': cssProxy,
    '@/styles/PricingCards.module.css': cssProxy,
    'next/link': () => null,
    '@/components/AffiliateOffer': { AffiliateOffer: () => null, useAffiliateOffer: () => null },
    '@/lib/affiliate-offer': offerLib,
    '@/components/ByVisitorOs': { ByVisitorOs: () => null },
    '@/components/PlatformIcons': { LinuxLogoIcon: () => null, WindowsLogoIcon: () => null },
    '@/components/Sale': { SaleCountdown: () => null, saleLastDay: () => '' },
    '@/lib/plan-checkout': { startCheckout: async () => false },
    '@/components/RenewalTerms': { RenewalTerms: () => null },
    '@/lib/lifetime-pricing': lifetimePricing,
    '@/lib/cloud-pricing-format': {
      formatCompactPoints: () => '',
      formatCompactPointsWithUnit: () => '',
      formatExactPoints: () => '',
      formatTierDiscount: () => '',
      tightenCjkSpacing: s => s,
    },
    '@/lib/cloud-plan-quotas': await loadTs('../src/lib/cloud-plan-quotas.ts'),
  })
  const stdCompare = pricingMod.planPrice({ name: 'Standard', group: 'You bring the AI', best: '' }, false, now, friend10)
  const expectedStd = offerLib.resolvePlanPricingOffer(friend10, {
    label: 'Standard',
    isCloud: false,
    lines: [{ unitCents: lt.standard.cents, quantity: 1 }],
    salePercentOff: 0,
  })
  assert.equal(stdCompare.price, lifetimePricing.usd(expectedStd.finalCents))
  assert.equal(stdCompare.was, lifetimePricing.usd(lt.standard.cents))

  const proMonthlyCompare = pricingMod.planPrice({ name: 'Pro', group: 'We bring the AI', best: '' }, false, now, friend10)
  assert.equal(proMonthlyCompare.price, '$45')
  assert.equal(proMonthlyCompare.was, '$50')

  // 5. Codex R3 #10: points-mode friend event delta shows actual moved points and returns null for 0 moved points.
  const { formatFriendEventDelta } = await inviteLib()
  assert.equal(formatFriendEventDelta({ reward_cents: -6000, reward_points: -500_000 }, true, 'en-US'), '−500,000 pts')
  assert.equal(formatFriendEventDelta({ reward_cents: -6000, reward_points: 0 }, true, 'en-US'), null)
  assert.equal(formatFriendEventDelta({ reward_cents: -6000, reward_points: 0 }, false, 'en-US'), '−$60')
})

test('Codex R4 #9: monthly-only Cloud coupon shows on monthly price (matching Checkout) and is absent on annual', async () => {
  const lifetimePricing = await loadTs('../src/lib/lifetime-pricing.ts')
  const stripePrices = await loadTs('../src/lib/stripe-prices.ts', { './lifetime-pricing': lifetimePricing })
  const discount = await loadTs('../src/lib/affiliate-discount.ts', {
    './lifetime-pricing': lifetimePricing,
    './stripe-prices': stripePrices,
  })
  const offerLib = await loadTs('../src/lib/affiliate-offer.ts')
  const cssProxy = new Proxy({}, { get: (_, prop) => String(prop) })
  const pricingMod = await loadTs('../src/components/Pricing.tsx', {
    '@/i18n/I18nText': { I18nText: () => null },
    '@/i18n/I18nProvider': { useI18n: () => ({ t: s => s, locale: 'en' }) },
    '@/i18n/locale': { countKey: () => 'other' },
    '@/images/hero-aurora-bloom.webp': { src: '', width: 1, height: 1 },
    '@/styles/Home.module.css': cssProxy,
    '@/styles/PlanComparison.module.css': cssProxy,
    '@/styles/PricingCards.module.css': cssProxy,
    'next/link': () => null,
    '@/components/AffiliateOffer': { AffiliateOffer: () => null, useAffiliateOffer: () => null },
    '@/lib/affiliate-offer': offerLib,
    '@/components/ByVisitorOs': { ByVisitorOs: () => null },
    '@/components/PlatformIcons': { LinuxLogoIcon: () => null, WindowsLogoIcon: () => null },
    '@/components/Sale': { SaleCountdown: () => null, saleLastDay: () => '' },
    '@/lib/plan-checkout': { startCheckout: async () => false },
    '@/components/RenewalTerms': { RenewalTerms: () => null },
    '@/lib/lifetime-pricing': lifetimePricing,
    '@/lib/cloud-pricing-format': {
      formatCompactPoints: () => '',
      formatCompactPointsWithUnit: () => '',
      formatExactPoints: () => '',
      formatTierDiscount: () => '',
      tightenCjkSpacing: s => s,
    },
    '@/lib/cloud-plan-quotas': await loadTs('../src/lib/cloud-plan-quotas.ts'),
  })

  const now = Date.parse('2026-12-10T00:00:00Z')
  const plusMonthlyPriceId = stripePrices.checkoutPriceId('monthly', now)
  const plusYearlyPriceId = stripePrices.checkoutPriceId('yearly', now)
  const monthlyOnlyStripe = {
    promotionCodes: {
      list: async ({ code }) => ({
        data: [
          {
            id: `promo_${code}`,
            code,
            active: true,
            customer: null,
            expires_at: null,
            max_redemptions: null,
            times_redeemed: 0,
            restrictions: { minimum_amount: null, minimum_amount_currency: null },
            coupon: {
              valid: true,
              percent_off: 20,
              amount_off: null,
              currency: 'usd',
              duration: 'once',
              duration_in_months: null,
              applies_to: { products: ['prod_plus_monthly_only'] },
            },
          },
        ],
      }),
    },
    prices: {
      retrieve: async (pid) => ({
        id: pid,
        currency: 'usd',
        unit_amount: pid === plusMonthlyPriceId ? 1000 : pid === plusYearlyPriceId ? 9600 : 5000,
        product: pid === plusMonthlyPriceId ? 'prod_plus_monthly_only' : `prod_other_${pid}`,
      }),
    },
  }
  const monthlyOnlyOffer = await discount.affiliateOffer(monthlyOnlyStripe, 'PLUSM20', now)
  assert.ok(monthlyOnlyOffer, 'monthly-only coupon must not disappear when annual uses a different product')
  assert.deepEqual(monthlyOnlyOffer.plans, ['Plus'])
  assert.deepEqual(monthlyOnlyOffer.lookupKeys, ['monthly'])

  // Checkout vs display on Plus Monthly: BOTH discount 200 cents ($10 -> $8).
  const checkoutMonthly = await discount.affiliateDiscountQuote(monthlyOnlyStripe, 'PLUSM20', [{ price: plusMonthlyPriceId, quantity: 1 }], now)
  const cardMonthly = offerLib.resolvePlanPricingOffer(monthlyOnlyOffer, {
    label: 'Plus', isCloud: true, lookupKey: 'monthly', lines: [{ unitCents: 1000, quantity: 1 }], salePercentOff: 0,
  })
  assert.equal(checkoutMonthly.off, 200)
  assert.equal(cardMonthly.offCents, 200)
  assert.equal(cardMonthly.finalCents, 800)
  const compareMonthly = pricingMod.planPrice({ name: 'Plus', group: 'We bring the AI', best: '' }, false, now, monthlyOnlyOffer)
  assert.deepEqual(compareMonthly, { price: '$8', was: '$10' })

  // Checkout vs display on Plus Annual: BOTH omit the monthly-only coupon.
  const checkoutYearly = await discount.affiliateDiscountQuote(monthlyOnlyStripe, 'PLUSM20', [{ price: plusYearlyPriceId, quantity: 1 }], now)
  const cardYearly = offerLib.resolvePlanPricingOffer(monthlyOnlyOffer, {
    label: 'Plus', isCloud: true, lookupKey: 'yearly', lines: [{ unitCents: 9600, quantity: 1 }], salePercentOff: 0,
  })
  assert.equal(checkoutYearly, null)
  assert.equal(cardYearly, null)
  const compareYearly = pricingMod.planPrice({ name: 'Plus', group: 'We bring the AI', best: '' }, true, now, monthlyOnlyOffer)
  assert.deepEqual(compareYearly, { price: '$8' })
})

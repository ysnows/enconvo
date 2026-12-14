import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

// A press on a plan's button on the pricing cards or the comparison table (src/lib/plan-checkout.ts).
// It answers true when the page is on its way somewhere (the download, sign-in, Stripe), and
// false when checkout didn't open, which Pricing.tsx then says under the button. A session the
// server refuses is not a failure to try again: the buyer signs in again and comes back to the plan.
//
// Run: node --test scripts/plan-checkout.test.mjs

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  esModuleInterop: true,
  target: ts.ScriptTarget.ES2020,
}

const SESSION = { user: { email: 'buyer@example.com' } }
const CHECKOUT_URL = 'https://checkout.stripe.com/c/pay/cs_test'

const json = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
})

/**
 * Loads the module beside stand-ins for the page (location, storage, fetch) and for what it
 * imports, and records what it did.
 */
async function page({ session = SESSION, answer = json(200, { url: CHECKOUT_URL }), signOut, getSession, os = null } = {}) {
  const seen = { events: [], requests: [], signOuts: [], downloads: [], removed: [], errors: [] }
  const window = { location: { href: 'https://www.enconvo.com/#pricing' } }
  const sessionStorage = { removeItem: (key) => seen.removed.push(key) }
  const fetch = async (url, init) => {
    seen.requests.push({ url, method: init.method, body: JSON.parse(init.body) })
    if (answer instanceof Error) throw answer
    return answer
  }
  const console = { ...globalThis.console, error: (...args) => seen.errors.push(args) }
  const mocks = {
    '@/i18n/locale': { localizePath: (path, locale) => (locale === 'en' ? path : `/${locale}${path}`) },
    '@/lib/analytics': { trackEvent: (name, params) => seen.events.push({ name, ...params }) },
    '@/lib/auth-flow': { ...(await authFlow()), LEFT_FOR_CHECKOUT_KEY: 'left-for-checkout' },
    '@/lib/affiliate-journey': { reportAffiliateDownload: () => seen.downloads.push('affiliate') },
    '@/lib/campaign-journey': { reportCampaignDownload: () => seen.downloads.push('campaign') },
    '@/lib/x-pixel': { trackXDownload: () => seen.downloads.push('x') },
    '@/lib/visitor-os': { readVisitorOs: () => os },
    '@/lib/desktop-downloads': {
      desktopDownloadUrl: (platform) =>
        `/api/desktop-download?platform=${platform}`,
    },
    '@/lib/supabase': {
      supabase: {
        auth: {
          getSession: getSession ?? (async () => ({ data: { session } })),
          signOut:
            signOut ??
            (async (options) => {
              seen.signOuts.push(options)
              return { error: null }
            }),
        },
      },
    },
  }
  const source = await readFile(new URL('../src/lib/plan-checkout.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', 'window', 'sessionStorage', 'fetch', 'console', outputText)(
    (name) => {
      if (!Object.hasOwn(mocks, name)) throw new Error(`Unexpected dependency: ${name}`)
      return mocks[name]
    },
    module,
    module.exports,
    window,
    sessionStorage,
    fetch,
    console
  )
  return { start: module.exports.startCheckout, window, seen }
}

const failures = (seen) => seen.events.filter((event) => event.name === 'checkout_failed')

/** The real sign-in return (src/lib/auth-flow.ts imports nothing): what the sign-in pages read back. */
async function authFlow() {
  const source = await readFile(new URL('../src/lib/auth-flow.ts', import.meta.url), 'utf8')
  const module = { exports: {} }
  new Function('module', 'exports', ts.transpileModule(source, { compilerOptions }).outputText)(module, module.exports)
  return module.exports
}
const returnOf = async (href) => (await authFlow()).purchaseReturn({ returnUrl: new URL(href, 'https://www.enconvo.com').searchParams.get('returnUrl') })

test('Free goes to the download and asks nobody for a session', async () => {
  for (const [placement, reported] of [
    [undefined, 'pricing_free'],
    ['comparison', 'pricing_comparison'],
  ]) {
    const { start, window, seen } = await page()
    assert.equal(await start('free', 'en', undefined, placement), true)
    assert.equal(window.location.href, 'https://api.enconvo.com/app/download')
    assert.deepEqual(seen.events, [{ name: 'download_click', arch: 'auto', placement: reported }])
    assert.deepEqual(seen.downloads, ['affiliate', 'campaign', 'x'])
    assert.deepEqual(seen.requests, [])
  }
})

test("Free on Windows or Linux downloads that system's Beta", async () => {
  for (const [os, channel] of [
    ['windows', 'exe'],
    ['linux', 'deb'],
  ]) {
    const { start, window, seen } = await page({ os })
    assert.equal(await start('free', 'en'), true)
    assert.equal(window.location.href, `/api/desktop-download?platform=${os}`)
    assert.deepEqual(seen.events, [
      {
        name: 'download_click',
        platform: os,
        channel,
        placement: 'pricing_free',
      },
    ])
    assert.deepEqual(seen.downloads, ['affiliate', 'campaign', 'x'])
  }
})

test('a signed-out buyer goes to sign in with the plan to come back to', async () => {
  const { start, window, seen } = await page({ session: null })
  assert.equal(await start('premium', 'de'), true)
  assert.equal(window.location.href, `/de/login?returnUrl=${encodeURIComponent('/pricing?plan=premium')}`)
  assert.deepEqual(seen.removed, ['left-for-checkout'])
  assert.deepEqual(seen.events, [{ name: 'begin_checkout', plan: 'premium', placement: 'plan_card', signed_in: false }])
  assert.deepEqual(seen.requests, [])
})

test('a signed-out buyer who wants their own code keeps that choice through sign-in', async () => {
  const { start, window } = await page({ session: null })
  assert.equal(await start('yearly', 'en', { ownCode: true }), true)
  assert.equal(window.location.href, `/login?returnUrl=${encodeURIComponent('/pricing?plan=yearly&code=own')}`)
})

test('a signed-out Teams buyer keeps the seats they chose through sign-in', async () => {
  const { start, window, seen } = await page({ session: null })
  assert.equal(await start('teams', 'en', { seats: 12 }), true)
  assert.equal(window.location.href, `/login?returnUrl=${encodeURIComponent('/pricing?plan=teams&seats=12')}`)
  assert.deepEqual(await returnOf(window.location.href), { plan: 'teams', ownCode: false, seats: 12 })
  assert.deepEqual(seen.requests, [])

  const own = await page({ session: null })
  await own.start('teams', 'ja', { seats: 30, ownCode: true })
  assert.deepEqual(await returnOf(own.window.location.href), { plan: 'teams', ownCode: true, seats: 30 })
})

test('a signed-in buyer goes on to the checkout the route made', async () => {
  const { start, window, seen } = await page()
  assert.equal(await start('teams', 'ja', { seats: 12 }, 'comparison'), true)
  assert.equal(window.location.href, CHECKOUT_URL)
  assert.deepEqual(seen.requests, [
    {
      url: '/api/subscription/checkout_sessions',
      method: 'POST',
      body: { lookupKey: 'teams', locale: 'ja', email: 'buyer@example.com', seats: 12 },
    },
  ])
  assert.deepEqual(seen.events, [{ name: 'begin_checkout', plan: 'teams', placement: 'comparison', signed_in: true }])
  assert.deepEqual(seen.signOuts, [])
})

test('checkout that did not open is a failure the page can show, and the buyer stays where they were', async () => {
  for (const [name, answer, status] of [
    ['the route failed', json(500, { statusCode: 500, message: 'boom' }), 500],
    ['the sign-in service is down', json(503, { error: 'unavailable', reason: 'auth_unavailable' }), 503],
    ['the plan was refused', json(400, { statusCode: 400, message: 'Unknown plan: nope' }), 400],
    ['the request was refused as cross-site', json(403, { error: 'Cross-site request refused' }), 403],
    ['the answer carried no link', json(200, {}), 200],
    ['the answer carried a link that is no text', json(200, { url: 42 }), 200],
    ['the answer was not JSON', { status: 502, ok: false, json: async () => { throw new SyntaxError('<html>') } }, 502],
    ['the request never got an answer', new TypeError('Failed to fetch'), 'no_answer'],
  ]) {
    const { start, window, seen } = await page({ answer })
    assert.equal(await start('pro_monthly', 'en'), false, name)
    assert.equal(window.location.href, 'https://www.enconvo.com/#pricing', name)
    assert.deepEqual(failures(seen), [{ name: 'checkout_failed', plan: 'pro_monthly', placement: 'plan_card', status }], name)
    assert.deepEqual(seen.signOuts, [], name)
    assert.equal(seen.errors.length, 1, name)
  }
})

test('a session check that throws is a failure too, with nothing sent', async () => {
  const { start, window, seen } = await page({
    getSession: async () => {
      throw new Error('storage unavailable')
    },
  })
  assert.equal(await start('standard', 'en'), false)
  assert.equal(window.location.href, 'https://www.enconvo.com/#pricing')
  assert.deepEqual(seen.requests, [])
  assert.deepEqual(seen.events, [{ name: 'checkout_failed', plan: 'standard', placement: 'plan_card', status: 'no_answer' }])
})

test('a session the server refuses is dropped here, and the buyer signs in again for the same plan', async () => {
  const { start, window, seen } = await page({ answer: json(401, { error: 'Invalid token' }) })
  assert.equal(await start('starter_yearly', 'fr', { ownCode: true }), true)
  assert.deepEqual(seen.signOuts, [{ scope: 'local' }])
  assert.equal(window.location.href, `/fr/login?returnUrl=${encodeURIComponent('/pricing?plan=starter_yearly&code=own')}`)
  assert.deepEqual(seen.removed, ['left-for-checkout'])
  assert.deepEqual(failures(seen), [{ name: 'checkout_failed', plan: 'starter_yearly', placement: 'plan_card', status: 401 }])
})

test('a points pack on the Cloud points page goes the same way, under its own placement', async () => {
  const { start, window, seen } = await page()
  assert.equal(await start('1500000_points', 'ja', undefined, 'cloud_points'), true)
  assert.equal(window.location.href, CHECKOUT_URL)
  assert.deepEqual(seen.requests, [
    { url: '/api/subscription/checkout_sessions', method: 'POST', body: { lookupKey: '1500000_points', locale: 'ja', email: 'buyer@example.com' } },
  ])
  assert.deepEqual(seen.events, [{ name: 'begin_checkout', plan: '1500000_points', placement: 'cloud_points', signed_in: true }])

  const failing = await page({ answer: json(500, { message: 'boom' }) })
  assert.equal(await failing.start('250000_points', 'en', undefined, 'cloud_points'), false)
  assert.equal(failing.window.location.href, 'https://www.enconvo.com/#pricing')
  assert.deepEqual(failures(failing.seen), [{ name: 'checkout_failed', plan: '250000_points', placement: 'cloud_points', status: 500 }])

  // A session the server refuses: sign in again, and on to this pack's checkout.
  const refused = await page({ answer: json(401, { error: 'Invalid token' }) })
  assert.equal(await refused.start('3000000_points', 'de', undefined, 'cloud_points'), true)
  assert.deepEqual(refused.seen.signOuts, [{ scope: 'local' }])
  assert.equal(refused.window.location.href, `/de/login?returnUrl=${encodeURIComponent('/pricing?plan=3000000_points')}`)
  assert.deepEqual(await returnOf(refused.window.location.href), { plan: '3000000_points', ownCode: false })
})

test('a refused session keeps the Teams seats for the sign-in that follows', async () => {
  const { start, window } = await page({ answer: json(401, { error: 'Invalid token' }) })
  assert.equal(await start('teams', 'en', { seats: 8 }), true)
  assert.deepEqual(await returnOf(window.location.href), { plan: 'teams', ownCode: false, seats: 8 })
})

test('a sign-out that fails still takes the buyer to sign in', async () => {
  const { start, window } = await page({
    answer: json(401, { error: 'Invalid token' }),
    signOut: async () => {
      throw new Error('offline')
    },
  })
  assert.equal(await start('monthly', 'en'), true)
  assert.equal(window.location.href, `/login?returnUrl=${encodeURIComponent('/pricing?plan=monthly')}`)
})

test('what the failure records carries no account detail', async () => {
  const { start, seen } = await page({ answer: json(500, { message: 'boom' }) })
  await start('yearly', 'en', { ownCode: true })
  for (const event of seen.events) {
    assert.ok(!JSON.stringify(event).includes('buyer@example.com'))
    assert.deepEqual(
      Object.keys(event).filter((key) => !['name', 'plan', 'placement', 'signed_in', 'own_code', 'status'].includes(key)),
      []
    )
  }
})

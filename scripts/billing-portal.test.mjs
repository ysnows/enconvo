import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

// Manage billing (the Account page, and every released app, which asks this site's route), and
// the sign-in check in front of the signed-in payment routes.
// - The billing page is the one of the customer that holds the account's subscription.
// - A sign-in service that fails answers 503, never the 401 that pages send to /login.
// No request leaves this process.

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon'
process.env.STRIPE_SECRET_KEY = 'stand-in'

async function loadTs(path, mocks = {}) {
  const url = new URL(path, import.meta.url)
  const { outputText } = ts.transpileModule(await readFile(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  })
  const module = { exports: {} }
  const requireFromFile = createRequire(url)
  new Function('require', 'module', 'exports', outputText)(
    (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name]
      if (name.startsWith('@/')) throw new Error(`unmocked ${name} in ${path}`)
      return requireFromFile(name)
    },
    module,
    module.exports
  )
  return module.exports
}

function response() {
  return {
    statusCode: 200,
    body: undefined,
    headers: {},
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value
      return this
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
    end() {
      return this
    },
  }
}

/** console.warn's calls while `run` runs. */
async function warnings(run) {
  const warn = console.warn
  const seen = []
  console.warn = (...args) => seen.push(args)
  try {
    return { result: await run(), seen }
  } finally {
    console.warn = warn
  }
}

// ---- The sign-in check -------------------------------------------------------------------------

const TOKEN = 'session-token-of-the-visitor'
const USER = { id: 'user-1', email: 'buyer@example.com', user_metadata: {} }

// What Supabase Auth answers to "whose session is this"; each test sets its own.
let answer = async () => ({ data: { user: USER }, error: null })

const auth = await loadTs('../src/utils/auth.ts', {
  '@/lib/auth-cookie': await loadTs('../src/lib/auth-cookie.ts'),
  '@/lib/request-origin': await loadTs('../src/lib/request-origin.ts'),
  '@supabase/supabase-js': {
    createClient: () => ({ auth: { getUser: (token) => answer(token) } }),
  },
})

/** A signed-in route asked with a token, the sign-in service answering as `getUser` does. */
async function signedInCall(getUser, headers = { authorization: `Bearer ${TOKEN}` }) {
  answer = getUser
  let reached = null
  const res = response()
  const { seen } = await warnings(() =>
    auth.withAuth(async (req, out) => {
      reached = req.user.email
      out.status(200).json({ ok: true })
    })({ method: 'POST', headers: { host: 'www.enconvo.com', ...headers }, cookies: {} }, res)
  )
  return { res, reached, warned: seen }
}

// As the client library reports a failure: an error object with the HTTP status it got.
const failing =
  (status, more = {}) =>
  async () => ({
    data: { user: null },
    error: Object.assign(new Error(more.message ?? 'failed'), status === undefined ? {} : { status }, more),
  })

const UNAVAILABLE = { error: 'Sign-in is temporarily unavailable. Please try again.', reason: 'auth_unavailable' }

test('a session the sign-in service names goes on to the route', async () => {
  const asked = []
  const { res, reached, warned } = await signedInCall(async (token) => {
    asked.push(token)
    return { data: { user: USER }, error: null }
  })
  assert.equal(res.statusCode, 200)
  assert.equal(reached, 'buyer@example.com')
  assert.deepEqual(asked, [TOKEN])
  assert.deepEqual(warned, [])
})

// An expired, revoked or forged token, a session that is gone, a deleted user.
for (const status of [400, 401, 403, 404, 422]) {
  test(`a session the sign-in service refuses (${status}) is a 401`, async () => {
    const { res, reached, warned } = await signedInCall(failing(status))
    assert.equal(res.statusCode, 401)
    assert.deepEqual(res.body, { error: 'Invalid token' })
    assert.equal(res.headers['retry-after'], undefined)
    assert.equal(reached, null)
    assert.deepEqual(warned, [])
  })
}

test('an answer with no account and no error is a 401', async () => {
  const { res, reached } = await signedInCall(async () => ({ data: { user: null }, error: null }))
  assert.equal(res.statusCode, 401)
  assert.deepEqual(res.body, { error: 'Invalid token' })
  assert.equal(reached, null)
})

// The billing route lists Stripe customers by this email: without one, Stripe would list them all.
for (const [name, user] of [
  ['no email', { id: 'user-1', email: '', user_metadata: {} }],
  ['no id', { id: '', email: 'buyer@example.com', user_metadata: {} }],
]) {
  test(`a session with ${name} is a 401, and the route is not reached`, async () => {
    const { res, reached } = await signedInCall(async () => ({ data: { user }, error: null }))
    assert.equal(res.statusCode, 401)
    assert.equal(reached, null)
  })
}

test('an answer that carries an error never reaches the route, even with an account in it', async () => {
  for (const status of [403, 503]) {
    const { res, reached } = await signedInCall(async () => ({
      data: { user: USER },
      error: Object.assign(new Error('failed'), { status }),
    }))
    assert.equal(res.statusCode, 401)
    assert.equal(reached, null)
  }
})

// A fetch that failed (0), a failure of its own, a gateway error, too many requests, a timeout.
for (const status of [0, 500, 502, 503, 504, 429, 408]) {
  test(`a sign-in service that fails (${status}) is a 503, not a sign-out`, async () => {
    const { res, reached } = await signedInCall(failing(status))
    assert.equal(res.statusCode, 503)
    assert.deepEqual(res.body, UNAVAILABLE)
    assert.equal(res.headers['retry-after'], '5')
    assert.equal(reached, null)
  })
}

test('an answer that could not be read, and anything thrown, is a 503', async () => {
  // An unreadable answer carries no status.
  const unreadable = await signedInCall(failing(undefined))
  assert.equal(unreadable.res.statusCode, 503)
  assert.deepEqual(unreadable.res.body, UNAVAILABLE)

  const thrown = await signedInCall(async () => {
    throw new TypeError('fetch failed')
  })
  assert.equal(thrown.res.statusCode, 503)
  assert.deepEqual(thrown.res.body, UNAVAILABLE)
  assert.equal(thrown.reached, null)
})

test("the gateway refusing this site's own key is a 503, though that answer is a 401", async () => {
  // No sign-in by the visitor changes it, so no page may send them to /login for it.
  const own = await signedInCall(failing(401, { message: 'Invalid API key' }))
  assert.equal(own.res.statusCode, 503)
  assert.deepEqual(own.res.body, UNAVAILABLE)
  // A refused session's 401 stays a sign-out.
  const session = await signedInCall(failing(401, { message: 'invalid JWT: token is expired' }))
  assert.equal(session.res.statusCode, 401)
})

test("the log names the failure's kind and status, and never the token", async () => {
  const { warned } = await signedInCall(failing(502, { name: 'AuthRetryableFetchError' }))
  assert.equal(warned.length, 1)
  assert.deepEqual(warned[0][1], { name: 'AuthRetryableFetchError', status: 502 })
  assert.equal(JSON.stringify(warned).includes(TOKEN), false)
  assert.equal(JSON.stringify(warned).includes('buyer@example.com'), false)
})

test('a request with no token at all is a 401, and the sign-in service is not asked', async () => {
  let asked = false
  const { res, reached } = await signedInCall(async () => {
    asked = true
    return { data: { user: USER }, error: null }
  }, {})
  assert.equal(res.statusCode, 401)
  assert.equal(reached, null)
  assert.equal(asked, false)
})

test('signInServiceFailed reads a refusal apart from a failure', () => {
  for (const status of [400, 401, 403, 404, 422]) assert.equal(auth.signInServiceFailed({ status }), false)
  for (const status of [0, 408, 429, 500, 502, 503, 504]) assert.equal(auth.signInServiceFailed({ status }), true)
  assert.equal(auth.signInServiceFailed({}), true)
  assert.equal(auth.signInServiceFailed(new Error('network')), true)
  assert.equal(auth.signInServiceFailed(null), true)
})

// ---- Which customer the billing page opens -----------------------------------------------------

const billing = await loadTs('../src/lib/billing-customer.ts')

test('an account that never paid through Stripe has no billing customer', () => {
  assert.equal(billing.billingCustomerId([]), null)
})

test('the customer that holds the subscription is taken, not the newest one', () => {
  // Newest first, as Stripe lists them: a points pack bought after subscribing.
  assert.equal(
    billing.billingCustomerId([
      { id: 'cus_points_pack', subscriptions: { data: [] } },
      { id: 'cus_subscription', subscriptions: { data: [{ status: 'active' }] } },
      { id: 'cus_first_purchase' },
    ]),
    'cus_subscription'
  )
})

for (const status of ['active', 'trialing', 'past_due']) {
  test(`a customer being charged (${status}) is taken over a newer one whose subscription isn't`, () => {
    assert.equal(
      billing.billingCustomerId([
        { id: 'cus_paused', subscriptions: { data: [{ status: 'paused' }] } },
        { id: 'cus_charging', subscriptions: { data: [{ status }] } },
      ]),
      'cus_charging'
    )
  })
}

test("a customer whose subscription hasn't ended is taken when none is charging", () => {
  assert.equal(
    billing.billingCustomerId([
      { id: 'cus_points_pack', subscriptions: { data: [] } },
      { id: 'cus_unpaid', subscriptions: { data: [{ status: 'unpaid' }] } },
    ]),
    'cus_unpaid'
  )
})

test('the newest customer is taken when none holds a subscription, or none was read', () => {
  assert.equal(
    billing.billingCustomerId([{ id: 'cus_newest', subscriptions: { data: [] } }, { id: 'cus_older' }]),
    'cus_newest'
  )
  // The list without subscriptions, and one that came back with none to read.
  assert.equal(billing.billingCustomerId([{ id: 'cus_newest' }, { id: 'cus_older' }]), 'cus_newest')
  assert.equal(billing.billingCustomerId([{ id: 'cus_newest', subscriptions: null }]), 'cus_newest')
})

// ---- The route ---------------------------------------------------------------------------------

/** The route with a stand-in Stripe that lists `customers`; `refuse` fails the list that expands. */
async function billingRoute(customers, { refuse } = {}) {
  const seen = { list: [], create: [] }
  class Stripe {
    constructor() {
      this.customers = {
        list: async (params) => {
          seen.list.push(params)
          if (params.expand && refuse) throw refuse
          return { data: params.expand ? customers : customers.map(({ id }) => ({ id })) }
        },
      }
      this.billingPortal = {
        sessions: {
          create: async (params) => {
            seen.create.push(params)
            return { url: 'https://billing.stripe.com/p/session/test' }
          },
        },
      }
    }
  }
  const route = await loadTs('../src/pages/api/subscription/billing_portal.ts', {
    stripe: Stripe,
    // The sign-in check has its own tests above.
    '@/utils/auth': { withAuth: (handler) => handler },
    '@/i18n/locale': {
      getLocale: (locale) => locale || 'en',
      localizePath: (path, locale) => (locale === 'en' ? path : `/${locale}${path}`),
    },
    '@/lib/billing-customer': billing,
  })
  return { handler: route.default, seen }
}

const billingRequest = (body = {}, headers = { origin: 'https://www.enconvo.com' }) => ({
  method: 'POST',
  headers,
  body,
  user: { email: 'buyer@example.com' },
})

const TWO_PURCHASES = [
  { id: 'cus_points_pack', subscriptions: { data: [] } },
  { id: 'cus_subscription', subscriptions: { data: [{ status: 'active' }] } },
]

test("the route reads every customer with their subscriptions in one call, and opens the subscription's", async () => {
  const { handler, seen } = await billingRoute(TWO_PURCHASES)
  const res = response()
  await handler(billingRequest(), res)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.body, { url: 'https://billing.stripe.com/p/session/test' })
  assert.deepEqual(seen.list, [{ email: 'buyer@example.com', limit: 100, expand: ['data.subscriptions'] }])
  assert.deepEqual(seen.create, [{ customer: 'cus_subscription', return_url: 'https://www.enconvo.com/account' }])
})

test('the return link leads to the Account page in the visitor language, and to the site for the app', async () => {
  const localized = await billingRoute(TWO_PURCHASES)
  await localized.handler(billingRequest({ locale: 'de' }), response())
  assert.equal(localized.seen.create[0].return_url, 'https://www.enconvo.com/de/account')
  // The app sends no Origin.
  const app = await billingRoute(TWO_PURCHASES)
  await app.handler(billingRequest({}, {}), response())
  assert.equal(app.seen.create[0].return_url, 'https://enconvo.com/account')
})

test("the return link stays on the site's own hosts, the .ai ones included, and nowhere else", async () => {
  const returnFor = async (origin) => {
    const { handler, seen } = await billingRoute(TWO_PURCHASES)
    await handler(billingRequest({ locale: 'de' }, { origin }), response())
    return seen.create[0].return_url
  }
  // A buyer signed in on the old domain comes back where their session is.
  assert.equal(await returnFor('https://www.enconvo.ai'), 'https://www.enconvo.ai/de/account')
  assert.equal(await returnFor('https://enconvo.ai'), 'https://enconvo.ai/de/account')
  assert.equal(await returnFor('https://test.enconvo.com'), 'https://test.enconvo.com/de/account')
  for (const evil of [
    'https://evil.example',
    'https://www.enconvo.com.evil.example',
    'http://www.enconvo.com',
    'null',
    'javascript:alert(1)',
  ]) {
    assert.equal(await returnFor(evil), 'https://enconvo.com/de/account', evil)
  }
})

test('an account that never paid gets no_customer, and Stripe is asked for no page', async () => {
  const { handler, seen } = await billingRoute([])
  const res = response()
  await handler(billingRequest(), res)
  assert.equal(res.statusCode, 404)
  assert.deepEqual(res.body, { reason: 'no_customer', message: 'No billing records.' })
  assert.deepEqual(seen.create, [])
})

// Stripe's refusal as the SDK reports it carries both marks; either one is enough.
for (const [name, marks] of [
  ['its type', { type: 'StripePermissionError' }],
  ['its status', { statusCode: 403 }],
  ['both', { type: 'StripePermissionError', statusCode: 403 }],
]) {
  test(`a key that may not read subscriptions (told by ${name}) still opens the newest customer's page`, async () => {
    const refuse = Object.assign(new Error('permission'), marks)
    const { handler, seen } = await billingRoute(TWO_PURCHASES, { refuse })
    const res = response()
    const { seen: warned } = await warnings(() => handler(billingRequest(), res))
    assert.equal(res.statusCode, 200)
    assert.deepEqual(seen.list, [
      { email: 'buyer@example.com', limit: 100, expand: ['data.subscriptions'] },
      { email: 'buyer@example.com', limit: 100 },
    ])
    assert.equal(seen.create[0].customer, 'cus_points_pack')
    assert.equal(warned.length, 1)
  })
}

/** The route's answer with console.error held back. */
async function quietly(handler, req) {
  const res = response()
  const error = console.error
  console.error = () => {}
  try {
    await handler(req, res)
  } finally {
    console.error = error
  }
  return res
}

test("any other Stripe failure is a 500 with a fixed text, never Stripe's own, and no page is made", async () => {
  const refuse = Object.assign(new Error('Invalid API Key provided: the key in use'), {
    type: 'StripeAuthenticationError',
    statusCode: 401,
  })
  const { handler, seen } = await billingRoute(TWO_PURCHASES, { refuse })
  const res = await quietly(handler, billingRequest())
  assert.equal(res.statusCode, 500)
  assert.deepEqual(res.body, { statusCode: 500, message: 'Could not open billing.' })
  assert.equal(seen.list.length, 1)
  assert.deepEqual(seen.create, [])
})

test('a request with no email asks Stripe nothing: an empty filter would list every customer', async () => {
  for (const email of ['', undefined]) {
    const { handler, seen } = await billingRoute(TWO_PURCHASES)
    const res = await quietly(handler, { ...billingRequest(), user: { email } })
    assert.equal(res.statusCode, 500)
    assert.deepEqual(seen.list, [])
    assert.deepEqual(seen.create, [])
  }
})

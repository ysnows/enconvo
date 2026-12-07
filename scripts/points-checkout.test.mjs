import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

// /api/subscription/checkout opens a Cloud points checkout for the Stripe customer stored on the
// signed-in account's row, only when Stripe says that customer is this account's: a stored id
// naming someone else's customer would put their saved cards in this checkout. No request leaves
// this process.
//
// Run: node --test scripts/points-checkout.test.mjs

const USER = { id: 'user-1', email: 'Buyer@Example.com' }

async function route({ stored, customers, body = {} }) {
  const calls = { retrieved: [], created: [], sessions: [], updates: [] }
  const stripe = {
    customers: {
      async retrieve(id) {
        calls.retrieved.push(id)
        if (!Object.hasOwn(customers, id)) throw Object.assign(new Error('No such customer'), { code: 'resource_missing' })
        return customers[id]
      },
      async create(params) {
        calls.created.push(params)
        return { id: 'cus_new' }
      },
    },
    prices: { list: async () => ({ data: [{ id: 'price_points' }] }) },
    checkout: {
      sessions: {
        async create(params) {
          calls.sessions.push(params)
          return { url: 'https://checkout.stripe.com/c/pay/cs_test' }
        },
      },
    },
  }
  const users = {
    select: () => ({ eq: () => ({ single: async () => ({ data: { stripe_customer_id: stored, email: USER.email }, error: null }) }) }),
    update: (values) => ({
      eq: async () => {
        calls.updates.push(values)
        return { error: null }
      },
    }),
  }
  const mocks = {
    stripe: function Stripe() {
      return stripe
    },
    '@/lib/auth-cookie': { authCookieOptions: {} },
    '@/lib/request-origin': { isForeignOrigin: () => false },
    '@supabase/auth-helpers-nextjs': {
      createServerSupabaseClient: () => ({
        auth: { getSession: async () => ({ data: { session: { user: USER } } }) },
        from: (table) => {
          assert.equal(table, 'users')
          return users
        },
      }),
    },
  }
  const url = new URL('../src/pages/api/subscription/checkout.ts', import.meta.url)
  const { outputText } = ts.transpileModule(await readFile(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  })
  const module = { exports: {} }
  const requireFromFile = createRequire(url)
  new Function('require', 'module', 'exports', outputText)(
    (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name]
      if (name.startsWith('@/')) throw new Error(`unmocked ${name}`)
      return requireFromFile(name)
    },
    module,
    module.exports
  )
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
  await module.exports.default({ method: 'POST', headers: {}, cookies: {}, body: { lookupKey: '250000_points', ...body } }, res)
  return { res, calls }
}

test("a stored customer that is someone else's is never charged; the account gets its own", async () => {
  const { res, calls } = await route({
    stored: 'cus_victim',
    customers: { cus_victim: { id: 'cus_victim', email: 'victim@example.com', metadata: {} } },
  })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(calls.retrieved, ['cus_victim'])
  assert.equal(calls.created.length, 1)
  assert.equal(calls.created[0].email, USER.email)
  assert.deepEqual(calls.updates, [{ stripe_customer_id: 'cus_new' }])
  assert.equal(calls.sessions[0].customer, 'cus_new')
})

test("the account's own stored customer is used, by email in any case or by the id this route gave it", async () => {
  for (const customer of [
    { id: 'cus_own', email: 'buyer@example.com', metadata: {} },
    { id: 'cus_own', email: null, metadata: { supabase_id: USER.id } },
  ]) {
    const { res, calls } = await route({ stored: 'cus_own', customers: { cus_own: customer } })
    assert.equal(res.statusCode, 200)
    assert.deepEqual(calls.created, [])
    assert.deepEqual(calls.updates, [])
    assert.equal(calls.sessions[0].customer, 'cus_own')
  }
})

test('a deleted or missing stored customer is replaced by a new one', async () => {
  for (const customers of [{ cus_gone: { id: 'cus_gone', deleted: true } }, {}]) {
    const { res, calls } = await route({ stored: 'cus_gone', customers })
    assert.equal(res.statusCode, 200)
    assert.equal(calls.created.length, 1)
    assert.equal(calls.sessions[0].customer, 'cus_new')
  }
})

test("the page Stripe returns to is the site's own, never one the request names elsewhere", async () => {
  const customers = { cus_own: { id: 'cus_own', email: 'buyer@example.com', metadata: {} } }
  const returns = async (body) => {
    const { calls } = await route({ stored: 'cus_own', customers, body })
    return [calls.sessions[0].success_url, calls.sessions[0].cancel_url]
  }
  assert.deepEqual(await returns({}), [
    'https://www.enconvo.com/account?success=cloud_points',
    'https://www.enconvo.com/cloud-points?canceled=true',
  ])
  assert.deepEqual(
    await returns({ successUrl: 'https://www.enconvo.ai/de/account?success=1', cancelUrl: 'https://enconvo.com/de/cloud-points' }),
    ['https://www.enconvo.ai/de/account?success=1', 'https://enconvo.com/de/cloud-points']
  )
  for (const evil of ['https://evil.example/account', '//evil.example/account', 'https://www.enconvo.com.evil.example/', 'javascript:alert(1)', 'https://user@evil.example/']) {
    assert.deepEqual(await returns({ successUrl: evil, cancelUrl: evil }), [
      'https://www.enconvo.com/account?success=cloud_points',
      'https://www.enconvo.com/cloud-points?canceled=true',
    ], evil)
  }
})

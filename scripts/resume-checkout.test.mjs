import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

// A buyer who signed in on the way to checkout goes on to it from the sign-in page
// (src/components/ResumeCheckout.tsx), with what they chose on Pricing: the plan, their own code,
// and for a Teams license the seats. Without the seats, checkout opens for the license's first five.
//
// Run: node --test scripts/resume-checkout.test.mjs

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  target: ts.ScriptTarget.ES2020,
}

async function load(path, mocks, globals = {}) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ...Object.keys(globals), outputText)(
    (name) => {
      if (!Object.hasOwn(mocks, name)) throw new Error(`Unexpected dependency: ${name}`)
      return mocks[name]
    },
    module,
    module.exports,
    ...Object.values(globals)
  )
  return module.exports
}

/** Signs in on a sign-in page that Pricing sent `returnUrl` to, and returns what checkout was asked for. */
async function resume(returnUrl, { answer = { ok: true, status: 200, json: async () => ({ url: 'https://checkout.example/session' }) } } = {}) {
  const authFlow = await load('../src/lib/auth-flow.ts', {})
  const seen = { requests: [], assigned: [], states: [], left: [] }
  const effects = []
  const window = {
    location: { assign: (url) => seen.assigned.push(url) },
    endorsely_referral: 'test-referral',
    addEventListener() {},
    removeEventListener() {},
  }
  const sessionStorage = { getItem: () => null, setItem: (_key, plan) => seen.left.push(plan), removeItem() {} }
  const fetch = async (path, options) => {
    seen.requests.push({ path, body: JSON.parse(options.body) })
    return answer
  }
  const console = { ...globalThis.console, error() {} }
  const { useResumeCheckout } = await load(
    '../src/components/ResumeCheckout.tsx',
    {
      react: {
        useCallback: (callback) => callback,
        useEffect: (effect) => effects.push(effect),
        useRef: () => ({ current: false }),
        useState: (value) => [value, (next) => seen.states.push(next)],
      },
      'react/jsx-runtime': {},
      'next/head': () => null,
      'next/link': () => null,
      'lucide-react': { Loader2: () => null },
      '@/components/Logo': { Logo: () => null },
      '@/components/ui/button': { Button: () => null },
      '@/i18n/I18nProvider': { useI18n: () => ({ t: (source) => source }) },
      '@/lib/auth-flow': authFlow,
    },
    { window, sessionStorage, fetch, console }
  )
  useResumeCheckout(authFlow.purchaseReturn({ returnUrl }), true, 'en')
  effects.forEach((effect) => effect())
  await new Promise((resolve) => setImmediate(resolve))
  return seen
}

test('a Teams buyer goes on to checkout for the seats they chose', async () => {
  const seen = await resume('/pricing?plan=teams&seats=12')
  assert.deepEqual(seen.requests, [
    {
      path: '/api/subscription/checkout_sessions',
      body: { lookupKey: 'teams', locale: 'en', endorsely_referral: 'test-referral', seats: 12 },
    },
  ])
  assert.deepEqual(seen.assigned, ['https://checkout.example/session'])
  assert.deepEqual(seen.left, ['teams'])
})

test('their own code goes along with the seats', async () => {
  const seen = await resume('/pricing?plan=teams&seats=30&code=own')
  assert.deepEqual(seen.requests[0].body, { lookupKey: 'teams', locale: 'en', endorsely_referral: 'test-referral', seats: 30, ownCode: true })
})

test('a plan with no seats sends none, and a seat count that is no whole number is left out', async () => {
  assert.deepEqual((await resume('/pricing?plan=standard')).requests[0].body, { lookupKey: 'standard', locale: 'en', endorsely_referral: 'test-referral' })
  assert.deepEqual((await resume('/pricing?plan=yearly&code=own')).requests[0].body, { lookupKey: 'yearly', locale: 'en', endorsely_referral: 'test-referral', ownCode: true })
  for (const seats of ['0', '-2', '1.5', 'abc', '12345'])
    assert.deepEqual((await resume(`/pricing?plan=teams&seats=${seats}`)).requests[0].body, { lookupKey: 'teams', locale: 'en', endorsely_referral: 'test-referral' }, seats)
})

test('checkout that does not open leaves the page saying so, with nowhere to go', async () => {
  const seen = await resume('/pricing?plan=teams&seats=12', { answer: { ok: false, status: 400, json: async () => ({ message: 'Teams seats must be between 5 and 500' }) } })
  assert.deepEqual(seen.assigned, [])
  assert.equal(seen.states.at(-1), 'failed')
})

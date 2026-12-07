import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import React from 'react'
import ts from 'typescript'

// /login with a returnUrl sends a visitor who is already signed in, or who signs in there, on to
// that page, and only to a page on this site: never another host, a scheme, a backslash path or an
// encoded double slash. The app's hand-off (from=app) never leaves the page.
//
// Run: node --test scripts/login-return.test.mjs

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  target: ts.ScriptTarget.ES2020,
}
const SITE = 'https://www.enconvo.com'
const BACKSLASH = String.fromCharCode(92)

const authFlow = { exports: {} }
new Function(
  'module',
  'exports',
  ts.transpileModule(await readFile(new URL('../src/lib/auth-flow.ts', import.meta.url), 'utf8'), { compilerOptions }).outputText
)(authFlow, authFlow.exports)

/** A stand-in for whatever the test doesn't look at: callable, and every property is itself. */
const anything = new Proxy(function () {}, {
  get: (target, key) => {
    if (key === Symbol.toPrimitive) return () => ''
    if (typeof key === 'symbol' || key === 'then' || key === 'defaultProps') return undefined
    return key === '__esModule' ? true : anything
  },
  apply: () => anything,
})

const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve))
}

/**
 * Renders /login once with `query`, runs its effects with a browser that already has a session
 * (or, with `signIn`, signs in through the form), and returns where the page sent the visitor.
 */
async function login(query, { signIn = false } = {}) {
  const url = new URL('../src/pages/login.tsx', import.meta.url)
  const source = await readFile(url, 'utf8')
  const moves = []
  const effects = []
  let listener
  const react = {
    ...React,
    useState: (initial) => [initial, () => {}],
    useEffect: (effect) => void effects.push(effect),
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useRef: (current) => ({ current }),
  }
  const router = {
    query,
    isReady: true,
    push: (to) => void moves.push(['push', to]),
    replace: (to) => void moves.push(['replace', to]),
  }
  const user = { id: 'user-1', email: 'buyer@example.com' }
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session: signIn ? null : { user } }, error: null }),
      getUser: async () => ({ data: { user }, error: null }),
      onAuthStateChange: (fn) => {
        listener = fn
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signOut: async () => ({}),
    },
  }
  const mocks = {
    react,
    'next/router': { useRouter: () => router },
    '@/i18n/I18nProvider': { useI18n: () => ({ t: (text) => text, locale: 'en' }) },
    '@/i18n/server': { i18nStaticProps: () => async () => ({ props: {} }) },
    '@/lib/supabase': { supabase },
    '@/lib/auth-flow': authFlow.exports,
    '@/components/ResumeCheckout': { ResumeCheckout: () => null, useResumeCheckout: () => ({ state: 'idle', retry() {} }) },
    '@/utils/app/native_router': { NativeRouter: { openApp: async () => 'opened' } },
  }
  const { outputText } = ts.transpileModule(source, { compilerOptions })
  const module = { exports: {} }
  const require = createRequire(url)
  new Function('require', 'module', 'exports', outputText)(
    (name) => (Object.hasOwn(mocks, name) ? mocks[name] : name === 'react/jsx-runtime' ? require(name) : anything),
    module,
    module.exports
  )
  module.exports.default()
  globalThis.window = { location: { search: '' } }
  for (const effect of effects) effect()
  await settle()
  if (signIn) {
    await listener('SIGNED_IN', { user })
    await settle()
  }
  return moves
}

const SAME_SITE = ['/ltd', '/redeem/ABCD-EFGH?via=partner', '/grokbot/connect', '/de/account?tab=plan#devices']
const OFF_SITE = [
  '//evil.example',
  '///evil.example',
  `/${BACKSLASH}evil.example`,
  `/${BACKSLASH}/evil.example`,
  `${BACKSLASH}${BACKSLASH}evil.example`,
  'https://evil.example',
  'HTTPS://evil.example/ltd',
  'javascript:alert(1)',
  'data:text/html,x',
  '%2F%2Fevil.example',
  '/.//evil.example',
  '/a/..//evil.example',
  '/\t/evil.example',
  '/\n/evil.example',
  ' /ltd',
]
// Encoded slashes and backslashes stay one path on this site: the browser never reads them as a host.
const ENCODED = ['/%2F%2Fevil.example', '/%5Cevil.example', '/%5C%5Cevil.example', '/%2f%2fevil.example']

/** Every place the page sent the visitor stays on this site, at a path that isn't `//host`. */
function staysHere(moves, returnUrl) {
  for (const [, to] of moves) {
    assert.equal(typeof to, 'string', `${JSON.stringify(returnUrl)} moved to ${JSON.stringify(to)}`)
    assert.ok(to.startsWith('/') && !to.startsWith('//') && !to.includes(BACKSLASH), `${JSON.stringify(returnUrl)} moved to ${JSON.stringify(to)}`)
    const resolved = new URL(to, SITE)
    assert.equal(resolved.origin, SITE, `${JSON.stringify(returnUrl)} left the site for ${resolved.origin}`)
    assert.ok(!resolved.pathname.startsWith('//'), `${JSON.stringify(returnUrl)} became ${resolved.pathname}`)
  }
}

test('a visitor already signed in goes on to a page on this site', async () => {
  for (const returnUrl of SAME_SITE) assert.deepEqual(await login({ returnUrl }), [['replace', returnUrl]], returnUrl)
  // The first value counts when the query repeats it.
  assert.deepEqual(await login({ returnUrl: ['/ltd', '//evil.example'] }), [['replace', '/ltd']])
})

test('a visitor already signed in stays on /login for anything that is not a path on this site', async () => {
  for (const returnUrl of OFF_SITE) assert.deepEqual(await login({ returnUrl }), [], JSON.stringify(returnUrl))
  for (const returnUrl of ['/', '/login', '/login?from=app', '/login#x']) assert.deepEqual(await login({ returnUrl }), [], returnUrl)
  for (const returnUrl of ENCODED) staysHere(await login({ returnUrl }), returnUrl)
})

test("the app's hand-off with a session already in the browser stays on /login, whatever the returnUrl", async () => {
  for (const returnUrl of [...SAME_SITE, ...OFF_SITE, ...ENCODED]) assert.deepEqual(await login({ from: 'app', returnUrl }), [], returnUrl)
})

test('signing in on the page follows the same rule', async () => {
  for (const returnUrl of SAME_SITE) assert.deepEqual(await login({ returnUrl }, { signIn: true }), [['push', returnUrl]], returnUrl)
  for (const returnUrl of OFF_SITE) assert.deepEqual(await login({ returnUrl }, { signIn: true }), [], JSON.stringify(returnUrl))
  for (const returnUrl of ENCODED) staysHere(await login({ returnUrl }, { signIn: true }), returnUrl)
})

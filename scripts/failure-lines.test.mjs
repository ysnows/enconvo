import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

// A page says a failure where it happened, in the page's language, never in a browser dialog.
// - Enconvo that didn't open (NativeRouter.openApp answers the line): /login, /register, /account
//   and /pay_success keep it and show it under the button that opens the app.
// - A field left empty on the sign-in and reset-password forms: the form's own error says so.
//
// Run: node --test scripts/failure-lines.test.mjs

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  target: ts.ScriptTarget.ES2020,
}
const LOCALES = ['de', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'zh-CN', 'zh-TW']
const HANDOFF = "Couldn't open Enconvo. Go back to the app and try signing in again."
const OFFLINE = 'Could not reach Enconvo. Check your connection and try again.'
const SERVER = 'Something went wrong. Please try again.'
const EMAIL = 'Please enter a valid email'
const PASSWORD = 'Enter your password.'

const catalog = async (locale) =>
  JSON.parse(await readFile(new URL(`../src/i18n/messages/${locale}.json`, import.meta.url), 'utf8'))
const ja = await catalog('ja')
const inJapanese = (text) => ja[text] ?? text
// Where a sign-in page goes next, checked as the pages check it. auth-flow.ts imports nothing.
const authFlow = { exports: {} }
new Function(
  'module',
  'exports',
  ts.transpileModule(await readFile(new URL('../src/lib/auth-flow.ts', import.meta.url), 'utf8'), { compilerOptions }).outputText
)(authFlow, authFlow.exports)
const { safeReturnPath } = authFlow.exports
/** Lets what a handler started finish: a timer it set for right after, then its promises. */
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 5))
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve))
}

/** A stand-in for whatever a test doesn't look at: callable, and every property is itself. */
const anything = new Proxy(function () {}, {
  get: (target, key) => {
    if (key === Symbol.toPrimitive) return () => ''
    if (typeof key === 'symbol' || key === 'then' || key === 'defaultProps') return undefined
    return key === '__esModule' ? true : anything
  },
  apply: () => anything,
})

/**
 * A page or component beside stand-ins for what it imports. Its states come from `state`, by the
 * names it declares them under, and every change it asks for is recorded in `seen.set`.
 */
async function load(path, { state = {}, mocks = {}, t = (text) => text, query = {} } = {}) {
  const url = new URL(path, import.meta.url)
  const source = await readFile(url, 'utf8')
  // The states in the order they are declared: `const [name, setName] = useState(`. A line that
  // is commented out declares nothing.
  const code = source.replace(/^\s*\/\/.*$/gm, '')
  const names = [...code.matchAll(/const \[(\w+), \w+\] =\s*(?:React\.)?useState\b/g)].map((match) => match[1])
  assert.equal(names.length, (code.match(/\buseState(?=[<(])/g) ?? []).length, `${path}: every state has a name`)
  const seen = { set: [], pushed: [], effects: [] }
  let cursor = 0
  const react = {
    ...React,
    useState: (initial) => {
      const name = names[cursor++ % names.length]
      return [Object.hasOwn(state, name) ? state[name] : initial, (value) => seen.set.push([name, value])]
    },
    useEffect: (effect) => void seen.effects.push(effect),
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useRef: (current) => ({ current }),
  }
  const router = { query, isReady: true, push: (to) => seen.pushed.push(to), replace() {} }
  const all = {
    react,
    'next/router': { useRouter: () => router },
    '@/i18n/I18nProvider': { useI18n: () => ({ t, locale: 'ja' }) },
    '@/i18n/server': { i18nStaticProps: () => async () => ({ props: {} }) },
    ...mocks,
  }
  const { outputText } = ts.transpileModule(source, { compilerOptions })
  const module = { exports: {} }
  const require = createRequire(url)
  new Function('require', 'module', 'exports', outputText)(
    (name) => (Object.hasOwn(all, name) ? all[name] : name === 'react/jsx-runtime' ? require(name) : anything),
    module,
    module.exports
  )
  const Component = module.exports.default
  const render = (props = {}) => {
    cursor = 0
    return Component(props)
  }
  return { render, seen, names }
}

/** Every element in a tree a component returned, depth first. */
function* elements(node) {
  if (Array.isArray(node)) for (const child of node) yield* elements(child)
  else if (node && typeof node === 'object' && node.props) {
    yield node
    yield* elements(node.props.children)
  }
}
const find = (tree, match) => [...elements(tree)].find(match)
const text = (node) =>
  typeof node === 'string'
    ? node
    : Array.isArray(node)
    ? node.map(text).join('')
    : node && typeof node === 'object' && node.props
    ? text(node.props.children)
    : ''
const alerts = (tree) => [...elements(tree)].filter((el) => el.props.role === 'alert')

/** A named stand-in component: found in a tree by its type, and its props read. */
const marker = (name) => Object.assign(() => null, { displayName: name })
const asDefault = (component) => ({ __esModule: true, default: component })
const openApp = (answer, calls = []) => ({
  NativeRouter: {
    openApp: async (...args) => {
      calls.push(args)
      return answer
    },
  },
})
const FAILED = { error: HANDOFF, reason: 'handoff' }

test('no page or component opens a browser dialog', async () => {
  const src = new URL('../src/', import.meta.url)
  const files = (await readdir(src, { recursive: true })).filter((file) => /\.(tsx?|jsx?)$/.test(file))
  assert.ok(files.length > 100, `${files.length} source files`)
  const found = []
  for (const file of files) {
    const lines = (await readFile(new URL(file, src), 'utf8')).split('\n')
    lines.forEach((line, index) => {
      if (/(?<![\w.$])(alert|confirm|prompt)\s*\(|\bwindow\.(alert|confirm|prompt)\s*\(/.test(line)) found.push(`${file}:${index + 1}`)
    })
  }
  assert.deepEqual(found, [])
})

test('the signed-in view says why Enconvo did not open, under the button that tries again', async () => {
  const Button = ({ children, onClick, ...rest }) => React.createElement('button', rest, children)
  const view = await load('../src/pages/components/LoginSuccess.tsx', {
    t: inJapanese,
    mocks: {
      '@/components/ui/button': { Button },
      '@/components/Logo': { Logo: () => null },
      'next/head': asDefault(() => null),
    },
  })
  const html = (props) => renderToStaticMarkup(view.render({ handleOpenApp() {}, user: null, fromApp: true, ...props }))
  const failed = html({ openError: HANDOFF })
  assert.ok(ja[HANDOFF] && ja[HANDOFF] !== HANDOFF)
  assert.ok(failed.includes(`${ja['Open Enconvo']}</button><p role="alert" class="text-center text-sm text-red-400">${ja[HANDOFF]}</p>`), failed)
  // What the Worker wrote reads as it came.
  assert.ok(html({ openError: 'This account can’t sign in.' }).includes('>This account can’t sign in.</p>'))
  // Without a failure there is no line, and the button is where it was.
  const quiet = html({})
  assert.ok(!quiet.includes('role="alert"'))
  assert.equal(failed.replace(/<p role="alert"[^>]*>[^<]*<\/p>/, ''), quiet)
})

test('the payment page says why Enconvo did not open, under its buttons', async () => {
  const Button = ({ children, onClick, asChild, ...rest }) => React.createElement('button', rest, children)
  const view = (query) =>
    load('../src/pages/components/PaySucess.tsx', {
      t: inJapanese,
      query,
      mocks: {
        '@/components/ui/button': { Button },
        '@/components/Logo': { Logo: () => null },
        'next/head': asDefault(() => null),
      },
    })
  const paid = await view({ success: 'true' })
  const failed = renderToStaticMarkup(paid.render({ handleOpenApp() {}, openError: OFFLINE }))
  assert.ok(failed.includes(`</button></div><p role="alert" class="mt-4 text-sm text-red-400">${ja[OFFLINE]}</p>`), failed)
  assert.ok(!renderToStaticMarkup(paid.render({ handleOpenApp() {} })).includes('role="alert"'))
  // A cancelled payment has no button that opens the app, so nothing to say about it.
  const cancelled = await view({ canceled: 'true' })
  assert.ok(!renderToStaticMarkup(cancelled.render({ handleOpenApp() {}, openError: OFFLINE })).includes('role="alert"'))
})

test('/login keeps the line for its signed-in view, from its own button and from the sign-in form', async () => {
  const Success = marker('LoginSuccess')
  const Form = marker('LoginForm')
  const login = (answer, state) =>
    load('../src/pages/login.tsx', {
      state,
      query: { from: 'app', source: 'settings' },
      mocks: {
        '@/utils/app/native_router': openApp(answer),
        '@/lib/auth-flow': { purchaseReturn: () => null, affiliateReturnPath: () => null, nativeCodeChallenge: () => undefined, safeReturnPath },
        '@/components/ResumeCheckout': { ResumeCheckout: marker('ResumeCheckout'), useResumeCheckout: () => ({ state: 'idle', retry() {} }) },
        '@/pages/components/LoginSuccess': asDefault(Success),
        './components/LoginForm': asDefault(Form),
      },
    })

  const failing = await login(FAILED, { loginState: 'success' })
  await find(failing.render(), (el) => el.type === Success).props.handleOpenApp()
  // The earlier line goes as the try starts, and the new one stays.
  assert.deepEqual(failing.seen.set, [['openError', ''], ['openError', HANDOFF]])

  const shown = await login(FAILED, { loginState: 'success', openError: HANDOFF })
  assert.equal(find(shown.render(), (el) => el.type === Success).props.openError, HANDOFF)

  const opening = await login('opened', { loginState: 'success', openError: HANDOFF })
  await find(opening.render(), (el) => el.type === Success).props.handleOpenApp()
  assert.deepEqual(opening.seen.set, [['openError', '']])

  // Signed out elsewhere: the form again, without the line.
  const signedOut = await login('signed_out', { loginState: 'success', openError: HANDOFF })
  await find(signedOut.render(), (el) => el.type === Success).props.handleOpenApp()
  assert.deepEqual(signedOut.seen.set, [['openError', ''], ['loginState', 'login'], ['user', null], ['navigation', []], ['openError', '']])

  // The sign-in form signs in, and hands a hand-off that failed to the page.
  const form = await login(FAILED, { loginState: 'login' })
  find(form.render(), (el) => el.type === Form).props.onOpenAppError(OFFLINE)
  assert.deepEqual(form.seen.set, [['openError', OFFLINE]])
})

test('/register keeps the line for its signed-in view', async () => {
  const Success = marker('LoginSuccess')
  const register = (answer, state) =>
    load('../src/pages/register.tsx', {
      state,
      query: { from: 'app' },
      mocks: {
        '@/utils/app/native_router': openApp(answer),
        '@/lib/auth-flow': { purchaseReturn: () => null, nativeCodeChallenge: () => undefined, safeReturnPath },
        '@/components/ResumeCheckout': { ResumeCheckout: marker('ResumeCheckout'), useResumeCheckout: () => ({ state: 'idle', retry() {} }) },
        '@/pages/components/LoginSuccess': asDefault(Success),
      },
    })
  const failing = await register(FAILED, { registerState: 'signed_in' })
  await find(failing.render(), (el) => el.type === Success).props.handleOpenApp()
  assert.deepEqual(failing.seen.set, [['openError', ''], ['openError', HANDOFF]])

  const shown = await register(FAILED, { registerState: 'signed_in', openError: HANDOFF })
  assert.equal(find(shown.render(), (el) => el.type === Success).props.openError, HANDOFF)

  const signedOut = await register('signed_out', { registerState: 'signed_in' })
  await find(signedOut.render(), (el) => el.type === Success).props.handleOpenApp()
  assert.deepEqual(signedOut.seen.set, [['openError', ''], ['registerState', 'register']])
})

test('/register opened by an app stays on its signed-in view and opens the app once, after the sign-in client is done', async () => {
  const Success = marker('LoginSuccess')
  const session = { user: { id: 'user-1' } }
  /** The page with a session in the browser, its effects run, and the sign-in client's callback in hand. */
  async function opened(query, answer) {
    const calls = []
    const callbacks = []
    const page = await load('../src/pages/register.tsx', {
      query,
      mocks: {
        // `answer` undefined: a hand-off that never comes back.
        '@/utils/app/native_router': { NativeRouter: { openApp: (...args) => (calls.push(args), answer === undefined ? new Promise(() => {}) : Promise.resolve(answer)) } },
        '@/lib/auth-flow': { purchaseReturn: () => null, nativeCodeChallenge: () => undefined, safeReturnPath },
        '@/components/ResumeCheckout': { ResumeCheckout: marker('ResumeCheckout'), useResumeCheckout: () => ({ state: 'idle', retry() {} }) },
        '@/pages/components/LoginSuccess': asDefault(Success),
        '@/lib/supabase': {
          createClientComponentClient: () => ({
            auth: {
              onAuthStateChange: (callback) => (callbacks.push(callback), { data: { subscription: { unsubscribe() {} } } }),
              getSession: async () => ({ data: { session } }),
              getUser: async () => ({ data: { user: session.user } }),
            },
          }),
        },
      },
    })
    page.render()
    for (const effect of page.seen.effects) effect()
    return { page, calls, signedIn: () => callbacks[0]('SIGNED_IN', session) }
  }
  const within = (promise, ms = 500) => Promise.race([promise.then(() => 'returned'), new Promise((resolve) => setTimeout(() => resolve('still waiting'), ms))])

  // The phone app: the sign-in client waits for this callback while it holds its lock, and the
  // hand-off asks that client for the session. A callback that waited for the hand-off would
  // never return, and Open Enconvo would do nothing.
  const phone = await opened({ from: 'app', source: 'companion' })
  assert.equal(await within(phone.signedIn()), 'returned')
  await settle()
  assert.equal(phone.calls.length, 1, 'opened by itself once, by the session check or the sign-in, whichever came first')
  await phone.signedIn()
  await settle()
  assert.equal(phone.calls.length, 1, 'a later sign-in event, as when the tab comes back, opens nothing again')
  assert.ok(phone.page.seen.set.some(([name, value]) => name === 'registerState' && value === 'signed_in'))
  assert.deepEqual(phone.page.seen.pushed, [])

  // The Mac app: the page used to leave for the homepage, where no line could say what failed.
  const mac = await opened({ from: 'app', source: 'settings' }, { error: HANDOFF, reason: 'handoff' })
  await mac.signedIn()
  await settle()
  assert.deepEqual(mac.page.seen.pushed, [])
  assert.equal(mac.calls.length, 1)
  assert.ok(mac.page.seen.set.some(([name, value]) => name === 'openError' && value === HANDOFF))
  assert.ok(!mac.page.seen.set.some(([name, value]) => name === 'registerState' && value !== 'signed_in'))

  // A session that ended elsewhere shows the form again, and the sign-up there opens the app.
  const ended = await opened({ from: 'app', source: 'companion' }, 'signed_out')
  await settle()
  assert.equal(ended.calls.length, 1)
  assert.ok(ended.page.seen.set.some(([name, value]) => name === 'registerState' && value === 'register'))
  await ended.signedIn()
  await settle()
  assert.equal(ended.calls.length, 2)

  // Not opened by an app: a sign-in goes where it always went, and no app is opened.
  const website = await opened({}, 'opened')
  await website.signedIn()
  await settle()
  assert.deepEqual(website.page.seen.pushed, ['/'])
  assert.deepEqual(website.calls, [])
})

test('/account says the line under its Open Enconvo button', async () => {
  const account = (answer, state) =>
    load('../src/pages/account.tsx', {
      state: { loading: false, user: anything, ...state },
      t: inJapanese,
      mocks: { '@/utils/app/native_router': openApp(answer) },
    })
  const button = (tree) => find(tree, (el) => el.type === 'button' && text(el).includes(ja['Open Enconvo']))

  const failing = await account(FAILED)
  await button(failing.render()).props.onClick()
  assert.deepEqual(failing.seen.set, [['openError', ''], ['openError', HANDOFF]])
  assert.deepEqual(failing.seen.pushed, [])

  const shown = await account(FAILED, { openError: HANDOFF })
  const lines = alerts(shown.render())
  assert.deepEqual(lines.map(text), [ja[HANDOFF]])
  assert.equal(lines[0].props.className, 'mt-2 text-right text-sm text-red-400')
  assert.deepEqual(alerts((await account(FAILED)).render()), [])

  // A session that ended goes to sign in, as before.
  const signedOut = await account('signed_out')
  await button(signedOut.render()).props.onClick()
  assert.deepEqual(signedOut.seen.pushed, ['/login?from=app'])
  assert.deepEqual(signedOut.seen.set, [['openError', '']])
})

test('/pay_success keeps the line for its buttons', async () => {
  const Paid = marker('PaySuccess')
  const calls = []
  const page = (answer, state) =>
    load('../src/pages/pay_success.tsx', {
      state,
      mocks: { '@/utils/app/native_router': openApp(answer, calls), './components/PaySucess': asDefault(Paid) },
    })
  const failing = await page(FAILED)
  find(failing.render(), (el) => el.type === Paid).props.handleOpenApp()
  await settle()
  assert.deepEqual(calls, [['account']])
  assert.deepEqual(failing.seen.set, [['openError', ''], ['openError', HANDOFF]])

  const shown = await page(FAILED, { openError: HANDOFF })
  assert.equal(find(shown.render(), (el) => el.type === Paid).props.openError, HANDOFF)

  const signedOut = await page('signed_out')
  find(signedOut.render(), (el) => el.type === Paid).props.handleOpenApp()
  await settle()
  assert.deepEqual(signedOut.seen.pushed, ['/login?from=app&source=account'])
})

test('a form says a missing field in its own error, and asks nothing', async () => {
  const Button = marker('Button')
  const asked = []
  const client = {
    createClientComponentClient: () => ({
      auth: {
        resetPasswordForEmail: async () => (asked.push('resetPasswordForEmail'), { error: null }),
        updateUser: async () => (asked.push('updateUser'), { data: {}, error: null }),
      },
    }),
  }
  const mocks = { '@/components/ui/button': { Button }, '@/lib/supabase': client }
  const press = (tree) => find(tree, (el) => el.type === Button && el.props.onClick).props.onClick()

  // Asking for a reset link without an email.
  const send = await load('../src/pages/reset_password_send.tsx', { mocks, t: inJapanese })
  await press(send.render())
  assert.deepEqual(send.seen.set, [['error', EMAIL]])
  // The page puts its error through t(), so the line reads in the page's language.
  const shown = await load('../src/pages/reset_password_send.tsx', { mocks, t: inJapanese, state: { error: EMAIL } })
  assert.ok(ja[EMAIL] && text(shown.render()).includes(ja[EMAIL]))

  // Setting a new password without one.
  const reset = await load('../src/pages/components/ResetPwdForm.tsx', { mocks, t: inJapanese })
  await press(reset.render({ setLoginState() {} }))
  assert.deepEqual(reset.seen.set, [['error', PASSWORD]])
  const said = await load('../src/pages/components/ResetPwdForm.tsx', { mocks, t: inJapanese, state: { error: PASSWORD } })
  assert.ok(ja[PASSWORD] && text(said.render({ setLoginState() {} })).includes(ja[PASSWORD]))
  assert.deepEqual(asked, [])

  // With a password, the earlier error goes as the request starts.
  const states = []
  const filled = await load('../src/pages/components/ResetPwdForm.tsx', {
    mocks: { ...mocks, '@/lib/auth-flow': { affiliateReturnPath: () => null } },
    state: { password: 'a-new-password', error: PASSWORD },
  })
  await press(filled.render({ setLoginState: (state) => states.push(state) }))
  assert.deepEqual(filled.seen.set.slice(0, 2), [['emailIsLoading', true], ['error', '']])
  assert.deepEqual(asked, ['updateUser'])
  assert.deepEqual(states, ['success'])

  // Signing in without an email: the form's error, translated where it is set.
  const signIns = []
  const form = await load('../src/pages/components/LoginForm.tsx', {
    t: inJapanese,
    mocks: { '@/lib/password-sign-in': { signInWithPassword: async () => (signIns.push('signIn'), { ok: false }), passwordSignInMessage: () => ({}) } },
  })
  find(form.render({ setLoginState() {}, setUser() {}, router: { query: {} } }), (el) => el.type === 'form').props.onSubmit({ preventDefault() {} })
  await settle()
  assert.deepEqual(form.seen.set, [['error', ja[EMAIL]]])
  assert.deepEqual(signIns, [])
})

test('every line a failure can say is translated, and reaches the pages that say it', async () => {
  for (const locale of LOCALES) {
    const messages = await catalog(locale)
    for (const line of [HANDOFF, OFFLINE, SERVER, EMAIL, PASSWORD]) assert.ok(messages[line] && messages[line] !== line, `${locale}: ${line}`)
  }
  const map = JSON.parse(await readFile(new URL('../src/i18n/message-map.json', import.meta.url), 'utf8'))
  const sent = (page, line) => assert.ok(map[page].includes(line) || map.common.includes(line), `${page}: ${line}`)
  // /reset_password ends on the sign-in page's signed-in view.
  for (const page of ['/login', '/register', '/account', '/pay_success', '/reset_password'])
    for (const line of [HANDOFF, OFFLINE, SERVER]) sent(page, line)
  for (const page of ['/login', '/reset_password_send']) sent(page, EMAIL)
  sent('/reset_password', PASSWORD)
})

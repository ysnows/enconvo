import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

// The Cloud points page (src/pages/cloud-points.tsx): a pack's button starts checkout the way a
// plan's button does (src/lib/plan-checkout.ts). A checkout that didn't open says so under that
// pack's button, in the page's language, and never in a browser dialog. A visitor who isn't
// signed in goes to sign in and comes back to the page.
//
// Run: node --test scripts/cloud-points.test.mjs

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  target: ts.ScriptTarget.ES2020,
}
const PAGE = new URL('../src/pages/cloud-points.tsx', import.meta.url)
const LINE = 'Could not open checkout. Please try again.'

/**
 * The page beside stand-ins for what it imports. Its states come from `state`, by the names it
 * declares them under, and every change it asks for is recorded.
 */
async function page({ state = {}, session = { user: { email: 'buyer@example.com' } }, leaving = true, getSession } = {}) {
  const source = await readFile(PAGE, 'utf8')
  // The states in the order the page declares them: `const [name, setName] = useState(`.
  const names = [...source.matchAll(/const \[(\w+), \w+\] = useState/g)].map((match) => match[1])
  const seen = { started: [], pushed: [], set: [], effects: [] }
  const values = { loading: false, ...state }
  let cursor = 0
  const react = {
    ...React,
    useState: (initial) => {
      const name = names[cursor++ % names.length]
      return [Object.hasOwn(values, name) ? values[name] : initial, (value) => seen.set.push([name, value])]
    },
    useEffect: (effect) => seen.effects.push(effect),
  }
  const HeadStub = ({ children }) => React.createElement('head-stub', null, children)
  const mock = {
    react,
    '@/i18n/I18nText': { I18nText: ({ source }) => source },
    '@/i18n/server': { i18nStaticProps: () => async () => ({ props: {} }) },
    '@/i18n/I18nProvider': {
      useI18n: () => ({
        t: (text, values = {}) =>
          text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? `{${key}}`)),
        locale: 'ja',
      }),
    },
    'next/router': { useRouter: () => ({ push: (url) => seen.pushed.push(url), back() {} }) },
    'next/image': { __esModule: true, default: ({ alt }) => React.createElement('img', { alt }) },
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children) },
    'next/head': { __esModule: true, default: HeadStub },
    '@/lib/cloud-pricing-format': {
      formatExactPoints: (points, locale) =>
        new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(points),
    },
    '@/lib/supabase': {
      supabase: { auth: { getSession: getSession ?? (async () => ({ data: { session } })) } },
    },
    '@/lib/plan-checkout': {
      startCheckout: async (...args) => {
        seen.started.push(args)
        return leaving
      },
    },
  }
  const { outputText } = ts.transpileModule(source, { compilerOptions })
  const module = { exports: {} }
  const require = createRequire(PAGE)
  new Function('require', 'module', 'exports', outputText)(
    (name) => (Object.hasOwn(mock, name) ? mock[name] : require(name)),
    module,
    module.exports
  )
  const CloudPoints = module.exports.default
  const render = () => {
    cursor = 0
    return CloudPoints()
  }
  return { render, html: () => renderToStaticMarkup(render()), seen, names, HeadStub }
}

/** Every element in a tree the page returned, depth first. */
function* elements(node) {
  if (Array.isArray(node)) for (const child of node) yield* elements(child)
  else if (node && typeof node === 'object' && node.props) {
    yield node
    yield* elements(node.props.children)
  }
}
const packButtons = (tree) => [...elements(tree)].filter((el) => el.type === 'button' && 'disabled' in el.props)
const packs = (html) => html.split('<h2').slice(1)

test('a pack\'s button starts that pack\'s checkout through the shared way, and waits for it', async () => {
  const { render, seen } = await page()
  const buttons = packButtons(render())
  assert.equal(buttons.length, 3)
  await buttons[1].props.onClick()
  assert.deepEqual(seen.started, [['1500000_points', 'ja', undefined, 'cloud_points']])
  // Waiting on this pack, any earlier failure cleared, and the wait ended once it answered.
  assert.deepEqual(seen.set, [
    ['pending', '1500000_points'],
    ['failed', null],
    ['pending', null],
  ])
})

test('a checkout that did not open is kept as that pack\'s failure', async () => {
  const { render, seen } = await page({ leaving: false })
  await packButtons(render())[2].props.onClick()
  assert.deepEqual(seen.set, [
    ['pending', '3000000_points'],
    ['failed', null],
    ['failed', '3000000_points'],
    ['pending', null],
  ])
})

test('the failure reads under the button of the pack that was pressed, and nowhere else', async () => {
  const { html } = await page({ state: { failed: '1500000_points' } })
  const [first, second, third] = packs(html())
  assert.ok(second.includes(`</button><p role="alert" class="mt-3 text-sm text-red-400">${LINE}</p>`), second)
  assert.ok(!first.includes('role="alert"') && !third.includes('role="alert"'))
  // The button is the way to try again: ready, and saying Purchase.
  assert.match(second, /<button class="[^"]*">Purchase<\/button>/)

  const none = await page()
  assert.ok(!none.html().includes('role="alert"'))
})

test('while one pack\'s checkout opens, it says so and every button waits', async () => {
  const { html } = await page({ state: { pending: '250000_points' } })
  const [first, second, third] = packs(html())
  assert.ok(first.includes('Processing...') && !first.includes('>Purchase<'))
  for (const pack of [first, second, third]) assert.match(pack, /<button disabled=""/)
  assert.ok(second.includes('>Purchase<') && third.includes('>Purchase<'))
})

test('a visitor who is not signed in goes to sign in and comes back to this page', async () => {
  for (const [name, options] of [
    ['no session', { session: null }],
    ['a session that cannot be read', { getSession: async () => { throw new Error('storage unavailable') } }],
  ]) {
    const { render, seen } = await page({ state: { loading: true }, ...options })
    render()
    for (const effect of seen.effects) effect()
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(seen.pushed, [`/login?returnUrl=${encodeURIComponent('/cloud-points')}`], name)
    assert.ok(!seen.set.some(([state]) => state === 'loading'), name)
  }
  const signedIn = await page({ state: { loading: true } })
  signedIn.render()
  for (const effect of signedIn.seen.effects) effect()
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(signedIn.seen.pushed, [])
  assert.ok(signedIn.seen.set.some(([state, value]) => state === 'loading' && value === false))
})

test('the page has its title and description inside <Head> while the sign-in check runs, as the server renders it', async () => {
  for (const loading of [true, false]) {
    const rendered = await page({ state: { loading } })
    const tree = rendered.render()
    const heads = [...elements(tree)].filter((el) => el.type === rendered.HeadStub)
    assert.equal(heads.length, 1, `exactly one <Head> (loading: ${loading})`)
    const inHead = [...elements(heads[0].props.children)]
    const title = inHead.find((el) => el.type === 'title')
    assert.equal(
      title?.props.children,
      'Buy Cloud Points Top-Up Packs | Enconvo',
      `title inside <Head> (loading: ${loading})`
    )
    assert.ok(
      inHead.some((el) => el.type === 'meta' && el.props.name === 'description'),
      `description inside <Head> (loading: ${loading})`
    )
  }
})

test('the page opens no browser dialog and carries its failure line in every language', async () => {
  const source = await readFile(PAGE, 'utf8')
  assert.doesNotMatch(source, /\balert\(|\bconfirm\(|\bprompt\(/)
  const map = JSON.parse(await readFile(new URL('../src/i18n/message-map.json', import.meta.url), 'utf8'))
  assert.ok(map['/cloud-points'].includes(LINE), 'the message map sends the line to this page')
  for (const locale of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'zh-CN', 'zh-TW']) {
    const messages = JSON.parse(await readFile(new URL(`../src/i18n/messages/${locale}.json`, import.meta.url), 'utf8'))
    assert.ok(messages[LINE] && messages[LINE] !== LINE, locale)
  }
})

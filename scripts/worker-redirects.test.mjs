import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

// worker.ts, the Worker's entry: which requests to the old enconvo.ai addresses answer 301 to
// www.enconvo.com and which are still served there, and the Accept-Language header it hands on. The
// Next server is a stub, so nothing is built and no request leaves this process.

const source = await readFile(new URL('../worker.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
})
const served = new Response('next', { status: 200 })
// The request the Worker last handed to the Next server.
let handed = null
const nextServer = {
  fetch: async (request) => {
    handed = request
    return served.clone()
  },
}
const module = { exports: {} }
new Function('require', 'module', 'exports', outputText)(
  (name) => {
    if (name === './.open-next/worker.js')
      return { __esModule: true, default: nextServer, DOQueueHandler: class {} }
    throw new Error(`unexpected import ${name}`)
  },
  module,
  module.exports
)
const worker = module.exports.default

const get = (url, method = 'GET') =>
  worker.fetch(new Request(url, { method }), {}, {})

async function assertServed(url, method) {
  const response = await get(url, method)
  assert.equal(response.status, 200, `${method || 'GET'} ${url}`)
  assert.equal(await response.text(), 'next')
}

const RETURNS = [
  '/pay_success?success=true&session_id=cs_test',
  '/de/pay_success?success=true&session_id=cs_test',
  '/zh-CN/pay_success?canceled=true',
  '/account',
  '/de/account',
  '/pt/account/',
]

test('Stripe returns to pay_success and account, in any locale, stay on www.enconvo.ai', async () => {
  for (const path of RETURNS)
    await assertServed(`https://www.enconvo.ai${path}`)
})

// The bare enconvo.ai has always answered 308 to www.enconvo.ai, so no checkout began there and no
// sign-in cookie was set on it: a return to it goes on to the same page on www.enconvo.ai.
test('a Stripe return to the bare enconvo.ai goes on to www.enconvo.ai, not .com', async () => {
  for (const path of RETURNS) {
    const response = await get(`https://enconvo.ai${path}`)
    assert.equal(response.status, 308, path)
    assert.equal(
      response.headers.get('Location'),
      `https://www.enconvo.ai${path}`
    )
  }
})

test('an ordinary .ai page answers one 301 to www.enconvo.com, path and query kept', async () => {
  for (const url of [
    'https://www.enconvo.ai/download?x=1&y=2',
    'https://enconvo.ai/de/changelog/2.5.18?utm_source=a',
    'https://www.enconvo.ai/',
    // Only the pages themselves stay, not anything that starts with their names.
    'https://www.enconvo.ai/accounts',
    'https://www.enconvo.ai/pay_success/x',
    'https://www.enconvo.ai/xx/account',
  ]) {
    const response = await get(url)
    const { pathname, search } = new URL(url)
    assert.equal(response.status, 301, url)
    assert.equal(
      response.headers.get('Location'),
      `https://www.enconvo.com${pathname}${search}`
    )
    assert.equal(
      response.headers.get('Strict-Transport-Security'),
      'max-age=63072000; includeSubDomains'
    )
  }
})

test("Supabase's returns, API calls, page data and posts stay on .ai", async () => {
  await assertServed('https://www.enconvo.ai/auth/callback?code=abc')
  await assertServed('https://www.enconvo.ai/de/ltd?code=abc')
  await assertServed(
    'https://www.enconvo.ai/reset_password?token_hash=t&type=recovery'
  )
  await assertServed('https://www.enconvo.ai/login?error=access_denied')
  await assertServed('https://www.enconvo.ai/api/tutorials')
  await assertServed('https://www.enconvo.ai/_next/data/build/en/index.json')
  await assertServed('https://www.enconvo.ai/download', 'POST')
})

test('http and the bare .com answer 308 to https://www.enconvo.com', async () => {
  let response = await get('https://enconvo.com/download?x=1')
  assert.equal(response.status, 308)
  assert.equal(
    response.headers.get('Location'),
    'https://www.enconvo.com/download?x=1'
  )
  response = await get('http://www.enconvo.com/ltd')
  assert.equal(response.status, 308)
  assert.equal(response.headers.get('Location'), 'https://www.enconvo.com/ltd')
  assert.equal(response.headers.get('Strict-Transport-Security'), null)
  await assertServed('https://www.enconvo.com/ltd')
})

test("the stay list's locales are the site's locales", async () => {
  const { locales, defaultLocale } = JSON.parse(
    await readFile(new URL('../src/i18n/config.json', import.meta.url), 'utf8')
  )
  const listed = source.match(/^const LOCALES = '([^']+)'$/m)[1].split('|')
  assert.deepEqual(
    listed.sort(),
    locales.filter((l) => l !== defaultLocale).sort()
  )
})

// OpenNext's own Accept-Language parser, the one that picks a page's language: the @opennextjs/aws
// that the installed @opennextjs/cloudflare uses.
const fromOpenNext = createRequire(
  realpathSync(
    new URL(
      '../node_modules/@opennextjs/cloudflare/package.json',
      import.meta.url
    )
  )
)
const { acceptLanguage } = await import(
  pathToFileURL(
    fromOpenNext.resolve('@opennextjs/aws/core/routing/i18n/accept-header.js')
  ).href
)
const { locales: LOCALES } = JSON.parse(
  await readFile(new URL('../src/i18n/config.json', import.meta.url), 'utf8')
)

async function hand(header, init = {}) {
  const headers = header === undefined ? {} : { 'Accept-Language': header }
  const request = new Request('https://www.enconvo.com/ja/plugins', {
    ...init,
    headers,
  })
  handed = null
  const response = await worker.fetch(request, {}, {})
  assert.equal(response.status, 200, header)
  return {
    language: handed.headers.get('accept-language'),
    same: handed === request,
  }
}

// Headers OpenNext's parser throws on (every page answered them 500), and what goes on instead.
const UNREADABLE = [
  ['en-US,en;q=0.9;q=0.9', 'en-US,en;q=0.9'], // a visitor's Edge, 2026-12-07
  ['en;q', null],
  ['en;q=', null],
  ['en;q=0.9,de;q=', 'en;q=0.9'],
  ['en;q=0.9,de;q', 'en;q=0.9'],
  ['en-US;level=1,de;q=0.5', 'en-US,de;q=0.5'],
  ['de;level=1;q=0.7, ja', 'de;q=0.7,ja'],
  [';q=0.5,ja;q=0.8', 'ja;q=0.8'],
  [';q=0.5', null],
]

test('an Accept-Language header OpenNext throws on goes on as one it reads', async () => {
  for (const [header, expected] of UNREADABLE) {
    assert.throws(
      () => acceptLanguage(header, LOCALES),
      /Invalid accept-language header/,
      header
    )
    const { language } = await hand(header)
    assert.equal(language, expected, header)
    if (language !== null)
      assert.doesNotThrow(() => acceptLanguage(language, LOCALES), header)
  }
  // The visitor's languages still choose the page's language.
  const first = async (header) =>
    acceptLanguage((await hand(header)).language, LOCALES)
  assert.equal(await first('en-US,en;q=0.9;q=0.9'), 'en')
  assert.equal(await first('ja;level=1,en;q=0.5'), 'ja')
})

test('a secondary language with a malformed q weight never outranks earlier languages', async () => {
  const first = async (header) =>
    acceptLanguage((await hand(header)).language ?? '', LOCALES)
  for (const [header, expectedHeader, expectedLocale] of [
    ['en;q=0.9,de;q=', 'en;q=0.9', 'en'],
    ['en;q=0.9,de;q', 'en;q=0.9', 'en'],
    ['en;q=0.9,de;q=foo', 'en;q=0.9', 'en'],
    ['en;q=0.9,de;q=2', 'en;q=0.9', 'en'],
    ['en;q=0.9,de;q=0.0001', 'en;q=0.9', 'en'],
    ['en;q=0.9,de;q=0.5=1', 'en;q=0.9', 'en'],
    ['de;q=,en;q=0.5', 'en;q=0.5', 'en'],
    ['en;q=0.9;q=,de;q=0.5', 'en;q=0.9,de;q=0.5', 'en'],
    ['en;q=0.9,de;q=0', 'en;q=0.9,de;q=0', 'en'],
  ]) {
    const { language } = await hand(header)
    assert.equal(language, expectedHeader, header)
    assert.equal(await first(header), expectedLocale, header)
  }
})

test('a header OpenNext reads, or none, goes on untouched in the same request', async () => {
  for (const header of [
    'en-US,en;q=0.9',
    'zh-CN, zh;q=0.8, *;q=0.5',
    'de-DE',
    '*',
    'fr;Q=0.4,it',
    'en;q=0.9,de;q=0',
  ]) {
    assert.doesNotThrow(() => acceptLanguage(header, LOCALES), header)
    assert.deepEqual(
      await hand(header),
      { language: header, same: true },
      header
    )
  }
  assert.deepEqual(await hand(undefined), { language: null, same: true })
})

test('a post with an unreadable header keeps its method and body', async () => {
  const { language } = await hand('en;q=0.9;q=0.9', {
    method: 'POST',
    body: 'x=1',
  })
  assert.equal(language, 'en;q=0.9')
  assert.equal(handed.method, 'POST')
  assert.equal(await handed.text(), 'x=1')
})

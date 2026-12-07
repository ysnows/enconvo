import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

// worker.ts, the Worker's entry: which requests to the old enconvo.ai addresses answer 301 to
// www.enconvo.com and which are still served there. The Next server is a stub, so nothing is built
// and no request leaves this process.

const source = await readFile(new URL('../worker.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
})
const served = new Response('next', { status: 200 })
const nextServer = { fetch: async () => served.clone() }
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

test('Stripe returns to pay_success and account, in any locale, stay on .ai', async () => {
  for (const host of ['https://www.enconvo.ai', 'https://enconvo.ai']) {
    await assertServed(`${host}/pay_success?success=true&session_id=cs_test`)
    await assertServed(`${host}/de/pay_success?success=true&session_id=cs_test`)
    await assertServed(`${host}/zh-CN/pay_success?canceled=true`)
    await assertServed(`${host}/account`)
    await assertServed(`${host}/de/account`)
    await assertServed(`${host}/pt/account/`)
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

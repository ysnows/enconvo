import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import test from 'node:test'
import ts from 'typescript'

// The security headers in next.config.js (pages and API routes) and public/_headers (the static
// files Cloudflare serves before the Worker), the Report-Only CSP's report route, and when the
// Cloudflare Web Analytics beacon loads. No request leaves this process.

const require = createRequire(import.meta.url)

async function loadTs(path, mocks = {}) {
  const url = new URL(path, import.meta.url)
  const { outputText } = ts.transpileModule(await readFile(url, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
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

const rules = await require('../next.config.js').headers()
const rule = (source) => rules.find((r) => r.source === source && !r.has)
const asObject = (headers) =>
  Object.fromEntries(headers.map(({ key, value }) => [key, value]))

function parseHeadersFile(text) {
  const blocks = new Map()
  let current
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      current = {}
      blocks.set(line.trim(), current)
    } else {
      const at = line.indexOf(':')
      current[line.slice(0, at).trim()] = line.slice(at + 1).trim()
    }
  }
  return blocks
}

const directives = (policy) =>
  Object.fromEntries(
    policy.split(';').map((d) => {
      const [name, ...sources] = d.trim().split(/\s+/)
      return [name, sources]
    })
  )

test('every page and API response gets the security headers', () => {
  const all = asObject(rule('/:path*').headers)
  assert.equal(
    all['Strict-Transport-Security'],
    'max-age=63072000; includeSubDomains'
  )
  assert.doesNotMatch(all['Strict-Transport-Security'], /preload/)
  assert.equal(all['X-Content-Type-Options'], 'nosniff')
  assert.equal(all['Referrer-Policy'], 'strict-origin-when-cross-origin')
  assert.equal(all['X-Frame-Options'], 'SAMEORIGIN')
  assert.equal(all['Content-Security-Policy'], "frame-ancestors 'self'")
  for (const feature of [
    'camera',
    'microphone',
    'geolocation',
    'payment',
    'usb',
  ]) {
    assert.match(
      all['Permissions-Policy'],
      new RegExp(`(^|, )${feature}=\\(\\)`)
    )
  }
})

test('the pages that allow no framing keep their stricter headers, after the general rule', () => {
  const order = rules.map((r) => r.source)
  for (const source of ['/unsubscribe', '/grokbot/:path*']) {
    assert.ok(order.indexOf(source) > order.indexOf('/:path*'), source)
    const headers = asObject(rule(source).headers)
    assert.equal(headers['X-Frame-Options'], 'DENY')
    assert.equal(headers['Content-Security-Policy'], "frame-ancestors 'none'")
  }
  assert.equal(
    asObject(rule('/unsubscribe').headers)['Referrer-Policy'],
    'no-referrer'
  )
})

test('public/_headers sends the same security headers for static files', async () => {
  const blocks = parseHeadersFile(
    await readFile(new URL('../public/_headers', import.meta.url), 'utf8')
  )
  const all = asObject(rule('/:path*').headers)
  const security = blocks.get('/*')
  assert.ok(security, 'a /* block')
  for (const key of [
    'Strict-Transport-Security',
    'X-Content-Type-Options',
    'Referrer-Policy',
    'Permissions-Policy',
    'X-Frame-Options',
    'Content-Security-Policy',
  ]) {
    assert.equal(security[key], all[key], key)
    // A second rule setting the same header would join both values with a comma.
    for (const [path, headers] of blocks) {
      if (path !== '/*')
        assert.ok(!(key in headers), `${path} sets ${key} again`)
    }
  }
})

test('worker.ts sends the same HSTS on its redirects as the pages and files get', async () => {
  const worker = await readFile(
    new URL('../worker.ts', import.meta.url),
    'utf8'
  )
  const hsts = worker.match(/^const HSTS = '([^']+)'$/m)?.[1]
  assert.equal(
    hsts,
    asObject(rule('/:path*').headers)['Strict-Transport-Security']
  )
})

test('the Report-Only policy reports to /api/csp-report and enforces nothing', () => {
  const all = asObject(rule('/:path*').headers)
  const policy = directives(all['Content-Security-Policy-Report-Only'])
  assert.deepEqual(policy['report-uri'], ['/api/csp-report'])
  assert.deepEqual(policy['report-to'], ['csp-endpoint'])
  assert.equal(all['Reporting-Endpoints'], 'csp-endpoint="/api/csp-report"')
  assert.ok(
    policy['script-src'].includes('https://static.cloudflareinsights.com')
  )
  assert.ok(policy['connect-src'].includes('https://cloudflareinsights.com'))
  assert.ok(policy['script-src'].includes('https://www.googletagmanager.com'))
  assert.ok(policy['frame-src'].includes('https://challenges.cloudflare.com'))
  assert.ok(
    !('frame-ancestors' in policy),
    'frame-ancestors stays in the enforced policy'
  )
  // A shared chat's snapshot may show pictures and styles from anywhere.
  const share = directives(
    asObject(rule('/share/:id').headers)['Content-Security-Policy-Report-Only']
  )
  for (const name of ['img-src', 'media-src', 'font-src', 'style-src']) {
    assert.ok(share[name].includes('https:'), name)
  }
  assert.deepEqual(share['report-uri'], ['/api/csp-report'])
})

function request(method, contentType, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)])
  req.method = method
  req.headers = contentType ? { 'content-type': contentType } : {}
  return req
}
function response() {
  const res = { statusCode: 0, headers: {} }
  res.setHeader = (k, v) => (res.headers[k] = v)
  res.status = (code) => ((res.statusCode = code), res)
  res.end = () => res
  return res
}
async function call(handler, ...args) {
  const lines = []
  const warn = console.warn
  console.warn = (line) => lines.push(line)
  const res = response()
  try {
    await handler(request(...args), res)
  } finally {
    console.warn = warn
  }
  return { status: res.statusCode, headers: res.headers, lines }
}

test('/api/csp-report logs one compact line per report, without visitor data', async () => {
  const {
    default: handler,
    config,
    logLine,
  } = await loadTs('../src/pages/api/csp-report.ts')
  assert.equal(config.api.bodyParser, false)

  const legacy = JSON.stringify({
    'csp-report': {
      'document-uri':
        'https://www.enconvo.com/zh-CN/redeem/SECRETCODE?email=a@b.c',
      'violated-directive': "img-src 'self'",
      'effective-directive': 'img-src',
      'blocked-uri': 'https://tracker.example.com/pixel.gif?uid=42',
      'source-file': 'https://www.enconvo.com/_next/static/chunks/main.js',
      disposition: 'report',
    },
  })
  let result = await call(handler, 'POST', 'application/csp-report', legacy)
  assert.equal(result.status, 204)
  assert.deepEqual(result.lines, [
    'csp-report directive=img-src blocked=https://tracker.example.com page=www.enconvo.com/zh-CN/redeem/:id source=https://www.enconvo.com disposition=report',
  ])
  // The same report again within the window is not logged again.
  result = await call(handler, 'POST', 'application/csp-report', legacy)
  assert.equal(result.status, 204)
  assert.deepEqual(result.lines, [])

  const reports = JSON.stringify([
    {
      type: 'csp-violation',
      url: 'https://www.enconvo.com/pricing?utm_source=x',
      body: {
        documentURL: 'https://www.enconvo.com/pricing?utm_source=x',
        blockedURL: 'inline',
        effectiveDirective: 'script-src-elem',
        sourceFile: 'https://www.enconvo.com/pricing',
        disposition: 'report',
      },
    },
    { type: 'deprecation', body: { id: 'x' } },
    {
      type: 'csp-violation',
      url: 'https://www.enconvo.com/',
      body: {
        documentURL: 'https://www.enconvo.com/',
        blockedURL: 'chrome-extension://abc/inject.js',
        effectiveDirective: 'script-src-elem',
      },
    },
  ])
  result = await call(handler, 'POST', 'application/reports+json', reports)
  assert.equal(result.status, 204)
  assert.deepEqual(result.lines, [
    'csp-report directive=script-src-elem blocked=inline page=www.enconvo.com/pricing source=https://www.enconvo.com disposition=report',
  ])
  for (const line of result.lines)
    assert.doesNotMatch(line, /utm_source|SECRETCODE|email/)

  assert.equal((await call(handler, 'GET')).status, 405)
  assert.equal((await call(handler, 'GET')).headers.Allow, 'POST')
  assert.equal(
    (await call(handler, 'POST', 'application/json', '{}')).status,
    415
  )
  assert.equal(
    (
      await call(
        handler,
        'POST',
        'application/csp-report',
        'x'.repeat(17 * 1024)
      )
    ).status,
    413
  )
  assert.equal(
    (await call(handler, 'POST', 'application/csp-report', 'not json')).status,
    204
  )

  // A flood keeps to the minute's budget, then says how many lines it left out.
  const minute = Date.UTC(2030, 0, 1)
  const violation = (n) => ({
    directive: 'img-src',
    blocked: `https://h${n}.example`,
    page: '/',
    host: 'www.enconvo.com',
    source: '-',
    disposition: 'report',
  })
  let logged = 0
  for (let n = 0; n < 200; n++) if (logLine(violation(n), minute)) logged++
  assert.equal(logged, 60)
  assert.match(logLine(violation(999), minute + 60_000), /dropped=140$/)
})

test('the Cloudflare Web Analytics beacon loads only with a token, and only on the public pages', async () => {
  const privacy = await loadTs('../src/lib/page-privacy.ts')
  const load = async (token) => {
    if (token === undefined)
      delete process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN
    else process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN = token
    return loadTs('../src/lib/web-analytics.ts')
  }
  const off = await load(undefined)
  assert.equal(off.cfWebAnalyticsEnabled, false)
  assert.equal(off.cfBeaconSettings('/'), null)

  const on = await load('test-token')
  const settings = '{"token":"test-token","spa":false}'
  for (const route of [
    '/',
    '/download',
    '/ltd',
    '/cloud-pricing',
    '/changelog',
    '/changelog/[slug]',
    '/affiliate',
    '/privacy',
  ]) {
    assert.equal(on.cfBeaconSettings(route), settings, route)
  }
  // Direct loads of pages whose address carries an id, a code or an account's data, pages search
  // engines skip, error pages, and anything not on the list.
  for (const route of [
    '/affiliate/payouts/[id]',
    '/affiliate/statements/[year]',
    '/affiliate/dashboard',
    '/grokbot/connect',
    '/account',
    '/login',
    '/pay_success',
    '/cloud-points',
    '/auth/callback',
    '/share/[id]',
    '/redeem/[code]',
    '/i/[code]',
    '/go/[code]/[[...sub]]',
    '/mcp/install',
    '/unsubscribe',
    '/device',
    '/components/button',
    '/404',
    '/_error',
    '/pricing',
    '',
    undefined,
  ]) {
    assert.equal(on.cfBeaconSettings(route), null, String(route))
  }
  // Every listed route is a real page, and none is one search engines skip.
  for (const route of on.CF_BEACON_ROUTES) {
    const file = route === '/' ? '/index' : route
    const exists = await Promise.any(
      [`${file}.tsx`, `${file}/index.tsx`].map((name) =>
        readFile(new URL(`../src/pages${name}`, import.meta.url))
      )
    ).then(
      () => true,
      () => false
    )
    assert.ok(exists, `${route} has no page`)
    assert.equal(privacy.isUnlistedRoute(route), false, route)
  }
  // Quotes or markup in the token can't break out of the attribute.
  assert.equal(
    JSON.parse((await load(`ab"c<'>d`)).cfBeaconSettings('/')).token,
    'abcd'
  )
  delete process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN
})

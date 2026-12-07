import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

// Verifies src/i18n/server.ts loads pre-sliced catalogs from the Cloudflare ASSETS binding on
// Workers (falling back to common.json on 404 and caching per isolate in production) and from
// disk in Node.js, without bundling src/i18n/messages/*.json or message-map.json into the Worker.
//
// Run: node --test scripts/i18n-server-assets.test.mjs

async function loadTs(filePath, mocks = {}) {
  const url = new URL(filePath, import.meta.url)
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
    (name) => (Object.hasOwn(mocks, name) ? mocks[name] : requireFromFile(name)),
    module,
    module.exports
  )
  return module.exports
}

const localeTools = await loadTs('../src/i18n/locale.ts')

test('src/i18n/server.ts has no static or dynamic imports of message catalogs or message-map.json', async () => {
  const source = await readFile(
    new URL('../src/i18n/server.ts', import.meta.url),
    'utf8'
  )
  assert.doesNotMatch(source, /(?:from|require\s*\()\s*['"]\.\/message-map\.json['"]/)
  assert.doesNotMatch(source, /import\s*\(\s*`\.\/messages\//)
})

test('sliceFileName produces unique URL-safe names for every route in message-map.json', async () => {
  const server = await loadTs('../src/i18n/server.ts', {
    './locale': localeTools,
  })
  const map = JSON.parse(
    await readFile(
      new URL('../src/i18n/message-map.json', import.meta.url),
      'utf8'
    )
  )
  const seen = new Map()
  for (const route of Object.keys(map)) {
    const file = server.sliceFileName(route)
    assert.match(file, /^[a-zA-Z0-9_-]+\.json$/, `${route} -> ${file}`)
    assert.equal(seen.has(file), false, `collision: ${seen.get(file)} & ${route}`)
    seen.set(file, route)
  }
  assert.equal(server.sliceFileName('/'), 'index.json')
  assert.equal(server.sliceFileName('common'), 'common.json')
  assert.equal(
    server.sliceFileName('/go/[code]/[[...sub]]'),
    'go___code___opt_sub.json'
  )
})

test('Cloudflare ASSETS binding serves route slices, falls back to common.json on 404, and caches in production', async () => {
  const prevEnv = process.env.NODE_ENV
  const sym = Symbol.for('__cloudflare-context__')
  const prevCtx = globalThis[sym]
  const fetches = []
  const assets = {
    async fetch(req) {
      const pathname = new URL(req.url).pathname
      fetches.push(pathname)
      if (pathname === '/i18n-data/ja/index.json') {
        return new Response(JSON.stringify({ Pricing: '料金' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (pathname === '/i18n-data/de/common.json') {
        return new Response(JSON.stringify({ Pricing: 'Preise' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response('not found', { status: 404 })
    },
  }
  try {
    process.env.NODE_ENV = 'production'
    const server = await loadTs('../src/i18n/server.ts', {
      './locale': localeTools,
    })

    // Direct context shape ({ env: { ASSETS } })
    globalThis[sym] = { env: { ASSETS: assets } }
    assert.deepEqual(await server.loadMessages('en', '/'), {})
    assert.deepEqual(await server.loadMessages('ja', '/'), { Pricing: '料金' })
    // Cached in production: second call does not hit ASSETS again.
    assert.deepEqual(await server.loadMessages('ja', '/'), { Pricing: '料金' })
    assert.deepEqual(fetches, ['/i18n-data/ja/index.json'])

    // AsyncLocalStorage shape ({ getStore() }) + 404 fallback to common.json
    globalThis[sym] = { getStore: () => ({ env: { ASSETS: assets } }) }
    assert.deepEqual(await server.loadMessages('de', '/unknown-route'), {
      Pricing: 'Preise',
    })
    assert.deepEqual(fetches.slice(1), [
      '/i18n-data/de/unknown-route.json',
      '/i18n-data/de/common.json',
    ])
  } finally {
    process.env.NODE_ENV = prevEnv
    if (prevCtx === undefined) delete globalThis[sym]
    else globalThis[sym] = prevCtx
  }
})

test('Node fallback reads scoped slices from src/i18n without ASSETS', async () => {
  const server = await loadTs('../src/i18n/server.ts', {
    './locale': localeTools,
  })
  const messages = await server.loadMessages('ja', '/')
  assert.ok(messages['Download for Windows'])
  assert.ok(Object.keys(messages).length < 800)
})

test('a catalog neither ASSETS nor the disk can give renders English, is not cached, and still fails the build', async () => {
  const prev = { env: process.env.NODE_ENV, phase: process.env.NEXT_PHASE }
  const sym = Symbol.for('__cloudflare-context__')
  const prevCtx = globalThis[sym]
  const prevError = console.error
  let fetches = 0
  let up = false
  const assets = {
    async fetch() {
      fetches++
      if (up) return Response.json({ Pricing: '料金' })
      return new Response('unavailable', { status: 503 })
    },
  }
  // A Worker has no source tree: every read from disk fails.
  const noDisk = {
    readFile: async () => {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    },
  }
  try {
    process.env.NODE_ENV = 'production'
    delete process.env.NEXT_PHASE
    console.error = () => {}
    const server = await loadTs('../src/i18n/server.ts', {
      './locale': localeTools,
      'fs/promises': noDisk,
    })
    globalThis[sym] = { env: { ASSETS: assets } }
    assert.deepEqual(await server.loadMessages('ja', '/download'), {})
    // The failure isn't kept: once ASSETS answers, the page is translated again.
    up = true
    assert.deepEqual(await server.loadMessages('ja', '/download'), {
      Pricing: '料金',
    })
    assert.equal(fetches, 2)

    // No context at all (no ASSETS binding) and no disk: English too.
    delete globalThis[sym]
    assert.deepEqual(await server.loadMessages('fr', '/ltd'), {})

    // While `next build` prerenders, the same failure stops the build.
    process.env.NEXT_PHASE = 'phase-production-build'
    await assert.rejects(server.loadMessages('de', '/ltd'), /ENOENT/)
  } finally {
    process.env.NODE_ENV = prev.env
    if (prev.phase === undefined) delete process.env.NEXT_PHASE
    else process.env.NEXT_PHASE = prev.phase
    console.error = prevError
    if (prevCtx === undefined) delete globalThis[sym]
    else globalThis[sym] = prevCtx
  }
})

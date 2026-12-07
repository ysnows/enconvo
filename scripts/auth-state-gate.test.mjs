import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

// The site header loads the Supabase client only when the browser could be signed in: a sign-in
// cookie in any of its forms, or a sign-in answer in the address. Everyone else gets no Supabase
// chunk and no session request. No request leaves this process.

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co'

async function loadTs(path) {
  const url = new URL(path, import.meta.url)
  const { outputText } = ts.transpileModule(await readFile(url, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(
    createRequire(url),
    module,
    module.exports
  )
  return module.exports
}

const { mayHaveAuthState } = await loadTs('../src/lib/auth-cookie.ts')

function withBrowser({ cookie = '', search = '', hash = '' }, run) {
  globalThis.document = { cookie }
  globalThis.window = { location: { search, hash } }
  try {
    return run()
  } finally {
    delete globalThis.document
    delete globalThis.window
  }
}

test('a sign-in cookie in any of its forms loads the client', () => {
  for (const cookie of [
    '__Host-sb-project-auth-token=%5B%22a%22%5D',
    'sb-project-auth-token=%5B%22a%22%5D',
    'theme=dark; __Host-sb-project-auth-token.0=base64-abc',
    'sb-project-auth-token-code-verifier=xyz',
    '_ga=1;sb-project-auth-token=x',
  ]) {
    assert.equal(withBrowser({ cookie }, mayHaveAuthState), true, cookie)
  }
})

test('a sign-in answer in the address loads the client', () => {
  assert.equal(
    withBrowser({ hash: '#access_token=a&refresh_token=b' }, mayHaveAuthState),
    true
  )
  assert.equal(
    withBrowser({ search: '?access_token=a' }, mayHaveAuthState),
    true
  )
  assert.equal(
    withBrowser(
      { hash: '#error=access_denied&error_description=x' },
      mayHaveAuthState
    ),
    true
  )
})

test('a visitor who never signed in loads nothing, whatever link they came from', () => {
  for (const state of [
    {},
    { cookie: '_ga=GA1.1.1; enconvo_cookie_consent=all' },
    { cookie: 'sb-other-auth-token=x' },
    { cookie: 'xsb-project-auth-token=x' },
    { search: '?invite=ABC' },
    { search: '?offer=welcome&via=friend&utm_source=x' },
    { hash: '#features' },
  ]) {
    assert.equal(
      withBrowser(state, mayHaveAuthState),
      false,
      JSON.stringify(state)
    )
  }
})

test('the server never loads it', () => {
  assert.equal(mayHaveAuthState(), false)
})

test('the site header asks before it imports the Supabase client', async () => {
  const source = await readFile(
    new URL('../src/components/SiteNav.tsx', import.meta.url),
    'utf8'
  )
  const gate = source.indexOf('if (!mayHaveAuthState()) return')
  const load = source.indexOf("import('@/lib/supabase')")
  assert.ok(gate > 0 && load > gate)
  assert.doesNotMatch(source, /^import .*@\/lib\/supabase/m)
})

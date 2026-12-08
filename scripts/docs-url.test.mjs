import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

// Docs links on enconvo.com point into the reader's language folder on docs.enconvo.ai,
// except for locales without docs (en, nl) and docs pages kept in English only.
//
// Run: node --test scripts/docs-url.test.mjs

async function loadLocaleTools() {
  const [source, config] = await Promise.all([
    readFile(new URL('../src/i18n/locale.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/i18n/config.json', import.meta.url), 'utf8'),
  ])
  const js = stripTypeScriptTypes(source).replace(
    /^import config from '\.\/config\.json'/m,
    `const config = ${config.trim()}`
  )
  return import(
    `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`
  )
}

const { locales, localizeDocsUrl } = await loadLocaleTools()

const EXPECTED_FOLDERS = {
  en: null,
  nl: null,
  'zh-CN': 'zh',
  'zh-TW': 'zh-hant',
  ja: 'ja',
  ko: 'ko',
  es: 'es',
  de: 'de',
  fr: 'fr',
  it: 'it',
  pt: 'pt',
  pl: 'pl',
}

test('covers every configured site locale and maps each to its docs folder', () => {
  assert.deepEqual(Object.keys(EXPECTED_FOLDERS).sort(), [...locales].sort())
  for (const [locale, folder] of Object.entries(EXPECTED_FOLDERS)) {
    const expected = folder
      ? `https://docs.enconvo.ai/${folder}/getting-started/windows`
      : 'https://docs.enconvo.ai/getting-started/windows'
    assert.equal(
      localizeDocsUrl('https://docs.enconvo.ai/getting-started/windows', locale),
      expected,
      locale
    )
    const rootExpected = folder
      ? `https://docs.enconvo.ai/${folder}`
      : 'https://docs.enconvo.ai/'
    assert.equal(
      localizeDocsUrl('https://docs.enconvo.ai/', locale),
      rootExpected,
      `${locale} root with slash`
    )
    const bareRootExpected = folder
      ? `https://docs.enconvo.ai/${folder}`
      : 'https://docs.enconvo.ai'
    assert.equal(
      localizeDocsUrl('https://docs.enconvo.ai', locale),
      bareRootExpected,
      `${locale} bare root`
    )
  }
})

test('preserves query strings and fragments, and handles already-localized docs URLs', () => {
  assert.equal(
    localizeDocsUrl(
      'https://docs.enconvo.ai/configuration/account#workspaces',
      'pl'
    ),
    'https://docs.enconvo.ai/pl/configuration/account#workspaces'
  )
  assert.equal(
    localizeDocsUrl(
      'https://docs.enconvo.ai/getting-started/linux?tab=deb#install',
      'zh-CN'
    ),
    'https://docs.enconvo.ai/zh/getting-started/linux?tab=deb#install'
  )
  assert.equal(
    localizeDocsUrl('https://docs.enconvo.ai/de/ai/chat#models', 'pl'),
    'https://docs.enconvo.ai/pl/ai/chat#models'
  )
  assert.equal(
    localizeDocsUrl('https://docs.enconvo.ai/zh-hant/ai/chat', 'en'),
    'https://docs.enconvo.ai/ai/chat'
  )
  assert.equal(
    localizeDocsUrl('https://docs.enconvo.ai/pl', 'nl'),
    'https://docs.enconvo.ai/'
  )
  assert.equal(
    localizeDocsUrl('https://docs.enconvo.ai/ai/chat', 'unknown'),
    'https://docs.enconvo.ai/ai/chat'
  )
})

test('keeps English-only docs pages in English for every locale', () => {
  const englishOnly = [
    'https://docs.enconvo.ai/changelog',
    'https://docs.enconvo.ai/changelog/',
    'https://docs.enconvo.ai/changelog#v2-5',
    'https://docs.enconvo.ai/changelog/2.5.18',
    'https://docs.enconvo.ai/extensions/plugin-formats',
    'https://docs.enconvo.ai/extensions/plugin-formats/manifest',
    'https://docs.enconvo.ai/extensions/provider-plugins',
    'https://docs.enconvo.ai/extensions/provider-plugins/openai#auth',
    'https://docs.enconvo.ai/extensions/extension-api-reference',
    'https://docs.enconvo.ai/extensions/extension-api-reference/chat?v=2',
    'https://docs.enconvo.ai/extensions/validation-codes',
    'https://docs.enconvo.ai/extensions/validation-codes/e001',
  ]
  for (const locale of locales) {
    for (const url of englishOnly) {
      assert.equal(localizeDocsUrl(url, locale), url, `${locale} ${url}`)
    }
  }
  // Stripping an incoming docs folder prefix still keeps English-only pages in English.
  assert.equal(
    localizeDocsUrl('https://docs.enconvo.ai/de/changelog', 'pl'),
    'https://docs.enconvo.ai/changelog'
  )
  // Neighboring paths outside the English-only prefixes still localize.
  for (const path of [
    '/extensions/overview',
    '/changelog-guide',
    '/extensions/plugin-formats-extra',
  ]) {
    assert.equal(
      localizeDocsUrl(`https://docs.enconvo.ai${path}`, 'pl'),
      `https://docs.enconvo.ai/pl${path}`
    )
  }
})

test('leaves non-docs URLs untouched', () => {
  for (const url of [
    'https://www.enconvo.com/download',
    'https://discord.gg/jYsdVRRK2k',
    'https://docs.enconvo.ai.example.com/getting-started/windows',
    'http://docs.enconvo.ai/getting-started/windows',
    '/use-cases',
    '#pricing',
    'mailto:support@enconvo.com',
    '',
  ]) {
    assert.equal(localizeDocsUrl(url, 'pl'), url, url)
  }
})

test('localizes every non-changelog use case docsUrl and keeps changelog links English', async () => {
  const source = await readFile(
    new URL('../src/data/useCases.ts', import.meta.url),
    'utf8'
  )
  const urls = [
    ...source.matchAll(/docsUrl:\s*['"](https:\/\/docs\.enconvo\.ai[^'"]*)['"]/g),
  ].map((match) => match[1])
  assert.ok(urls.length > 0, 'found docsUrl entries in useCases.ts')
  for (const url of urls) {
    const isChangelog = new URL(url).pathname === '/changelog'
    assert.equal(localizeDocsUrl(url, 'en'), url)
    assert.equal(localizeDocsUrl(url, 'nl'), url)
    if (isChangelog) {
      assert.equal(localizeDocsUrl(url, 'pl'), url)
      assert.equal(localizeDocsUrl(url, 'de'), url)
    } else {
      assert.ok(
        localizeDocsUrl(url, 'pl').startsWith('https://docs.enconvo.ai/pl/'),
        url
      )
      assert.ok(
        localizeDocsUrl(url, 'zh-CN').startsWith('https://docs.enconvo.ai/zh/'),
        url
      )
      assert.ok(
        localizeDocsUrl(url, 'zh-TW').startsWith(
          'https://docs.enconvo.ai/zh-hant/'
        ),
        url
      )
    }
  }
})

async function tsxFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const out = []
  for (const entry of entries) {
    const target = new URL(
      entry.isDirectory() ? `${entry.name}/` : entry.name,
      dir
    )
    if (entry.isDirectory()) out.push(...(await tsxFiles(target)))
    else if (entry.name.endsWith('.tsx')) out.push(target)
  }
  return out
}

test('no rendered component or page hardcodes an unlocalized docs.enconvo.ai href', async () => {
  const files = [
    ...(await tsxFiles(new URL('../src/components/', import.meta.url))),
    ...(await tsxFiles(new URL('../src/pages/', import.meta.url))),
  ]
  for (const file of files) {
    const source = await readFile(file, 'utf8')
    assert.doesNotMatch(
      source,
      /\bhref\s*=\s*["']https:\/\/docs\.enconvo\.ai/,
      `bare docs href in ${file.pathname}`
    )
  }
  for (const rel of [
    '../src/components/Footer.tsx',
    '../src/components/SiteNav.tsx',
    '../src/components/UseCaseGallery.tsx',
    '../src/pages/download.tsx',
    '../src/pages/ltd.tsx',
  ]) {
    const source = await readFile(new URL(rel, import.meta.url), 'utf8')
    assert.match(source, /\blocalizeDocsUrl\(/, `${rel} uses localizeDocsUrl`)
  }
})

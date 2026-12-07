import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  readPage,
  sitemapEntries,
  sitemapXml,
} from './generate-i18n-sitemap.mjs'

// The sitemap is read from what `next build` wrote: a fake .next tree stands in for it here.

const ORIGIN = 'https://www.enconvo.com'
const locales = ['en', 'zh-CN']

function page({ canonical, robots, dateModified }) {
  return `<!DOCTYPE html><html><head><title>x</title>${
    robots ? `<meta name="robots" content="${robots}"/>` : ''
  }${canonical ? `<link rel="canonical" href="${canonical}"/>` : ''}${
    dateModified
      ? `<script type="application/ld+json">{"@graph":[{"@type":"WebPage","dateModified":"${dateModified}"}]}</script>`
      : ''
  }</head><body></body></html>`
}

function build(pages, { ssr = [] } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'sitemap-test-'))
  const server = path.join(root, '.next/server')
  const routes = {}
  const manifest = {}
  for (const [address, html, srcRoute] of pages) {
    const file = path.join(server, 'pages', `${address}.html`)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, html)
    if (srcRoute !== undefined) routes[address] = { srcRoute }
    else manifest[address] = `pages${address}.html`
  }
  for (const route of ssr) manifest[route] = `pages${route}.js`
  manifest['/_app'] = 'pages/_app.js'
  manifest['/api/hello'] = 'pages/api/hello.js'
  mkdirSync(server, { recursive: true })
  writeFileSync(
    path.join(server, 'pages-manifest.json'),
    JSON.stringify(manifest)
  )
  writeFileSync(
    path.join(root, '.next/prerender-manifest.json'),
    JSON.stringify({ routes })
  )
  return root
}

const both = (pagePath, extra = {}, srcRoute = null) =>
  locales.map((locale) => {
    const address = `/${locale}${pagePath === '/' ? '' : pagePath}`
    const local = locale === 'en' ? pagePath : address
    return [
      locale === 'en' && pagePath === '/' ? '/en' : address,
      page({ canonical: `${ORIGIN}${local}`, ...extra }),
      srcRoute ?? (pagePath === '/' ? '/' : pagePath),
    ]
  })

test('lists indexable pages in every language, with alternates and x-default', () => {
  const root = build([
    ...both('/'),
    ...both('/download'),
    ...both('/changelog/2-5-20', {}, '/changelog/[slug]'),
  ])
  try {
    const { entries } = sitemapEntries({
      root,
      locales,
      defaultLocale: 'en',
      dates: null,
    })
    assert.deepEqual(
      entries.map((entry) => entry.loc),
      [
        `${ORIGIN}/`,
        `${ORIGIN}/zh-CN`,
        `${ORIGIN}/changelog/2-5-20`,
        `${ORIGIN}/zh-CN/changelog/2-5-20`,
        `${ORIGIN}/download`,
        `${ORIGIN}/zh-CN/download`,
      ]
    )
    assert.deepEqual(entries[4].alternates, [
      { hreflang: 'en', href: `${ORIGIN}/download` },
      { hreflang: 'zh-CN', href: `${ORIGIN}/zh-CN/download` },
      { hreflang: 'x-default', href: `${ORIGIN}/download` },
    ])
    const xml = sitemapXml(entries)
    assert.match(xml, /<loc>https:\/\/www\.enconvo\.com\/zh-CN<\/loc>/)
    assert.doesNotMatch(xml, /<lastmod>/, 'no lastmod without git history')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('leaves out noindex, error, API and server-rendered pages', () => {
  const root = build(
    [
      ...both('/'),
      ...both('/login', { robots: 'noindex, follow' }),
      ...both('/ltd', { robots: 'noindex, follow' }),
      ...both('/404', {}, '/404'),
    ],
    { ssr: ['/share/[id]'] }
  )
  try {
    const { entries, serverRendered } = sitemapEntries({
      root,
      locales,
      defaultLocale: 'en',
      dates: null,
    })
    assert.deepEqual(
      entries.map((entry) => new URL(entry.loc).pathname),
      ['/', '/zh-CN']
    )
    assert.deepEqual(serverRendered, ['/share/[id]'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('stops the build when an indexable page names another canonical', () => {
  const root = build([
    ...both('/'),
    ['/en/cookies', page({ canonical: `${ORIGIN}/privacy` }), '/cookies'],
  ])
  try {
    assert.throws(
      () => sitemapEntries({ root, locales, defaultLocale: 'en', dates: null }),
      /\/cookies \(canonical: https:\/\/www\.enconvo\.com\/privacy\)/
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('lastmod comes from JSON-LD dateModified first, then the page sources, and is left out for pages that read files', () => {
  const root = build([
    ...both('/'),
    ...both('/changelog', { dateModified: '2026-12-05' }),
    ...both('/releases'),
    ...both('/notes'),
    ...both('/notes/2-5-18', {}, '/notes/[slug]'),
  ])
  mkdirSync(path.join(root, 'src/pages/notes'), { recursive: true })
  mkdirSync(path.join(root, 'src/lib'), { recursive: true })
  writeFileSync(path.join(root, 'src/pages/index.tsx'), 'export default 1')
  writeFileSync(path.join(root, 'src/pages/changelog.tsx'), 'export default 1')
  // Two pages share the module that reads their notes: neither one owns it, and a commit to
  // either page file says nothing about when a note changed.
  writeFileSync(
    path.join(root, 'src/lib/notes.ts'),
    "import { readFile } from 'node:fs/promises'\nexport const notes = 1"
  )
  const readsNotes = "import { notes } from '@/lib/notes'\nexport default notes"
  writeFileSync(path.join(root, 'src/pages/notes.tsx'), readsNotes)
  writeFileSync(path.join(root, 'src/pages/notes/[slug].tsx'), readsNotes)
  writeFileSync(
    path.join(root, 'src/pages/releases.tsx'),
    "import fs from 'node:fs/promises'\nexport default 1"
  )
  try {
    const dates = () => '2026-11-30T10:00:00+08:00'
    const { entries } = sitemapEntries({
      root,
      locales,
      defaultLocale: 'en',
      dates,
    })
    const lastmod = Object.fromEntries(
      entries.map((entry) => [new URL(entry.loc).pathname, entry.lastmod])
    )
    assert.equal(lastmod['/'], '2026-11-30T10:00:00+08:00')
    assert.equal(lastmod['/changelog'], '2026-12-05')
    assert.equal(
      lastmod['/releases'],
      undefined,
      'a page that reads files has no git date'
    )
    assert.equal(lastmod['/notes'], undefined, 'a shared file reader too')
    assert.equal(
      lastmod['/notes/2-5-18'],
      undefined,
      'a release page with no dateModified has no lastmod'
    )
    assert.equal(lastmod['/zh-CN/notes/2-5-18'], undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reads robots, canonical and dateModified from a rendered head', () => {
  const html =
    '<html><head><meta name="robots" content="index, follow, max-image-preview:large"/>' +
    '<link rel="canonical" href="https://www.enconvo.com/ja/terms?a=1&amp;b=2"/>' +
    '<script type="application/ld+json">[{"dateModified":"2026-01-02"},{"dateModified":"2026-03-04"}]</script>' +
    '</head></html>'
  assert.deepEqual(readPage(html), {
    noindex: false,
    canonical: ['https://www.enconvo.com/ja/terms?a=1&b=2'],
    modified: '2026-03-04',
  })
})

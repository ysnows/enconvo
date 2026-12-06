// Check the changelog as crawlers and first visits get it, without JS: the page stays small,
// its archive files are served, each stable release has its own page, and other versions 404.
// Local: CHANGELOG_CHECK_SITE=http://localhost:8784 node scripts/check-changelog.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

const config = JSON.parse(
  await readFile(new URL('../src/i18n/config.json', import.meta.url), 'utf8')
)
const base = process.env.CHANGELOG_CHECK_SITE || 'http://localhost:3001'
const pageBudget = Number(process.env.CHANGELOG_GZIP_BUDGET || 150_000)
const localize = (path, locale) =>
  locale === 'en' ? path : `/${locale}${path}`

async function get(path) {
  const response = await fetch(new URL(path, base), {
    headers: { 'Accept-Language': 'en', 'User-Agent': 'Googlebot' },
    redirect: 'manual',
  })
  return { response, body: await response.text() }
}

function nextData(html) {
  const json = html.match(
    /<script id="__NEXT_DATA__" type="application\/json"[^>]*>([^<]+)<\/script>/
  )?.[1]
  assert.ok(json, '__NEXT_DATA__ present')
  return JSON.parse(json)
}

const { body: page } = await get('/changelog')
const { stable, heads, archive } = nextData(page).props.pageProps
assert.ok(stable.length > 10, 'every stable release is listed')
assert.ok(stable[0].sections.length > 0, 'the latest release ships its notes')
assert.ok(heads.length > 0, 'the newest beta ships its notes')
for (const entry of stable)
  assert.match(
    page,
    new RegExp(`id="${entry.id}"`),
    `${entry.id} anchor in HTML`
  )

const full = new Map()
for (const url of [archive.stable, archive.betas]) {
  assert.match(url, /^\/changelog-data\/(stable|betas)-[0-9a-f]{12}\.json$/)
  const { response, body } = await get(url)
  assert.equal(response.status, 200, url)
  const entries = JSON.parse(body)
  assert.ok(
    entries.length > 0 && entries[0].sections,
    `${url} holds full notes`
  )
  for (const entry of entries) full.set(entry.id, entry)
  console.log(
    `${url}: ${body.length} B, ${gzipSync(body).length} B gzip, ` +
      `cache-control: ${response.headers.get('cache-control')}`
  )
}

for (const locale of config.locales) {
  const target = localize('/changelog', locale)
  const { response, body } = await get(target)
  assert.equal(response.status, 200, target)
  const gzip = gzipSync(body, { level: 9 }).length
  console.log(`${target}: ${body.length} B, ${gzip} B gzip`)
  assert.ok(gzip <= pageBudget, `${target}: ${gzip} B gzip over ${pageBudget}`)

  for (const entry of [stable[0], full.get(stable.at(-1).id)]) {
    const path = `/changelog/${entry.id}`
    const release = localize(path, locale)
    const { response, body: html } = await get(release)
    assert.equal(response.status, 200, release)
    assert.match(html, new RegExp(`<html[^>]*lang="${locale}"`), release)
    assert.match(
      html,
      new RegExp(`<title[^>]*>[^<]*${entry.version}[^<]*</title>`),
      release
    )
    assert.match(html, /<meta name="description" content="[^"]+"/, release)
    const canonical = [
      ...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/g),
    ].map((match) => match[1])
    assert.deepEqual(
      canonical,
      [`https://www.enconvo.com${release}`],
      `${release}: one canonical`
    )
    for (const language of [...config.locales, 'x-default'])
      assert.match(
        html,
        new RegExp(
          `hreflang="${language}"[^>]*href="https://www\\.enconvo\\.com${localize(
            path,
            language === 'x-default' ? 'en' : language
          )}"`,
          'i'
        ),
        `${release}: ${language} alternate`
      )
    const item = entry.sections.find((section) => section.items.length)
      ?.items[0]
    assert.ok(item, `${entry.id} has notes`)
    const words = item.replace(/[*`_[\]()<>&"']/g, ' ').match(/[A-Za-z]{6,}/g)
    for (const word of words.slice(0, 3))
      assert.ok(html.includes(word), `${release}: notes in HTML (${word})`)
  }
}

for (const path of [
  '/changelog/v-0-0-1',
  '/zh-CN/changelog/v-9-9-9',
  `/changelog/${heads[0].id}`,
]) {
  const { response, body } = await get(path)
  assert.equal(response.status, 404, path)
  assert.match(body, /<html[^>]*lang=/, `${path}: the site's 404 page`)
  assert.ok(
    !body.includes('__NEXT_DATA__') || body.includes('"page":"/404"'),
    path
  )
}

console.log('changelog checks passed')

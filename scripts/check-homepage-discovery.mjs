import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const base = process.env.SITE_CHECK_URL || 'http://localhost:3106'
const origin = 'https://www.enconvo.com'
async function get(path, userAgent = 'Googlebot') {
  const response = await fetch(new URL(path, base), {
    headers: { 'User-Agent': userAgent },
  })
  assert.equal(response.status, 200, path)
  return response.text()
}
const canonical = (html) =>
  [
    ...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"[^>]*>/g),
  ].map((m) => m[1])
const sitemap = await get('/sitemap.xml')
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
const { locales } = JSON.parse(
  await readFile(new URL('../src/i18n/config.json', import.meta.url), 'utf8')
)
// The build lists every indexable page it rendered, in every language.
assert.equal(new Set(locations).size, locations.length)
assert.equal(locations.length % locales.length, 0)
for (const path of ['/use-cases', '/cloud-pricing', '/download', '/zh-CN/download'])
  assert.ok(locations.includes(`${origin}${path}`), path)
for (const path of ['/login', '/account', '/ltd', '/redeem', '/grokbot/connect'])
  assert.ok(!locations.includes(`${origin}${path}`), path)
for (const location of locations) {
  assert.equal(new URL(location).origin, origin)
  const html = await get(new URL(location).pathname)
  assert.deepEqual(canonical(html), [location], `canonical: ${location}`)
  assert.ok(!/<meta[^>]*name="robots"[^>]*content="[^"]*noindex/.test(html))
  // Next 15 marks head tags it manages with data-next-head.
  assert.ok(/<title\b[^>]*>[^<]+<\/title>/.test(html))
}
const robots = await get('/robots.txt')
assert.match(robots, /User-agent: \*\s+Allow: \/\s+Disallow: \/api\//)
assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`))
const guide = await get('/llms.txt')
assert.ok(
  guide.includes('native AI assistant') &&
    guide.includes(`${origin}/cloud-pricing`)
)
for (const agent of ['Googlebot', 'OAI-SearchBot', 'PerplexityBot']) {
  const html = await get('/', agent)
  const json = [
    ...html.matchAll(
      /<script[^>]*type="application\/ld\+json"[^>]*>([^<]+)<\/script>/g
    ),
  ].map((m) => JSON.parse(m[1]))
  const graph = json.find((item) => item['@graph'])?.['@graph']
  assert.equal(graph?.length, 5)
  const app = graph.find((item) => item['@type'] === 'SoftwareApplication')
  assert.equal(
    app.operatingSystem,
    'macOS 14 or later, Windows 10 or later, Linux'
  )
  assert.equal(app.featureList.length, 7)
  assert.ok(!app.aggregateRating && !app.review, 'no invented review signals')
  assert.equal(app.offers[0].price, '0')
  assert.ok(app.offers.every((offer) => offer.priceCurrency === 'USD'))
  const faq = graph.find((item) => item['@type'] === 'FAQPage')
  assert.ok(
    faq.mainEntity.some((question) => question.name === 'What is Enconvo?'),
    'the FAQ markup repeats the questions the page shows'
  )
  assert.ok(
    html.includes('What is Enconvo?') &&
      html.includes('Which platforms and devices does Enconvo support?')
  )
  assert.ok(
    html.includes('summary_large_image') &&
      html.includes('enconvo-speak-select-ask-v3.jpg')
  )
  assert.ok(
    /poster="\/_next\/static\/media\/enconvo-launch-film-v28c\.[\w-]+\.webp"/.test(html) &&
      html.includes('id="hero-tab-launch-film" role="tab" aria-selected="true"')
  )
  const tabs = [...html.matchAll(/id="hero-tab-([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(tabs, [
    'launch-film', 'app-sidebar', 'popbar', 'dynamic-island', 'voice',
    'meeting-caption', 'ai-companion',
  ])
  assert.ok(
    html.includes('<video src="https://file.enconvo.com/videos/enconvo-launch-film-v28c.mp4"') &&
      html.includes('preload="none"'),
    'the opening showcase uses the shared MP4 player'
  )
  assert.ok(!html.includes('<iframe'), 'the homepage has no embedded player')
  assert.ok(!html.includes('autoPlay=""') && !html.includes('autoplay=""'))
  assert.ok(
    !html.includes('fonts.googleapis.com') && !html.includes('js.stripe.com')
  )
  assert.ok(html.includes('max-image-preview:large'))
  console.log(
    `PASS: server-rendered product facts, metadata and media for ${agent}`
  )
}
for (const path of ['/login', '/register', '/reset_password_send']) {
  assert.match(await get(path), /name="robots" content="noindex, follow"/)
}
for (const [path, destination] of [
  ['/downloads', '/download'],
  ['/developer', 'https://docs.enconvo.ai/'],
  ['/payment', '/'],
]) {
  const response = await fetch(new URL(path, base), { redirect: 'manual' })
  assert.equal(response.status, 308, path)
  assert.equal(response.headers.get('location'), destination, path)
}
console.log(
  'PASS: sitemap, canonical URLs, crawler access, llms navigation, private-page noindex, removed-page redirects'
)

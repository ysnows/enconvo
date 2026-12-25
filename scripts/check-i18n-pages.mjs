import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const config = JSON.parse(
  await readFile(new URL('../src/i18n/config.json', import.meta.url), 'utf8')
)
const base = process.env.I18N_CHECK_SITE || 'http://localhost:3001'
const publicPages = [
  '/',
  '/use-cases',
  '/compare/multica',
  '/compare/raycast',
  '/cloud-pricing',
  '/changelog',
  '/privacy',
  '/terms',
  '/affiliate',
  '/affiliate/terms',
]
const privatePages = [
  '/login',
  '/login/apple',
  '/register',
  '/reset_password_send',
  '/affiliate/dashboard',
  '/account',
  '/redeem',
  '/redeem/ABCD-EFGH-JKMN',
  '/affiliate/payouts/test-payout',
  '/affiliate/statements/2026',
]
const localize = (path, locale) =>
  locale === 'en' ? path : `/${locale}${path === '/' ? '' : path}`
const canonical = (html) =>
  [
    ...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"[^>]*>/g),
  ].map((m) => m[1])
const attribute = (html, key) =>
  [...html.matchAll(/<meta\b([^>]+)>/g)]
    .find(([, attrs]) => attrs.includes(`property="${key}"`))?.[1]
    .match(/content="([^"]+)"/)?.[1]
for (const locale of config.locales) {
  const messages =
    locale === 'en'
      ? {}
      : JSON.parse(
          await readFile(
            new URL(`../src/i18n/messages/${locale}.json`, import.meta.url),
            'utf8'
          )
        )
  for (const path of [...publicPages, ...privatePages]) {
    const target = localize(path, locale)
    const response = await fetch(new URL(target, base), {
      headers: { 'Accept-Language': 'en', 'User-Agent': 'Googlebot' },
    })
    assert.equal(response.status, 200, target)
    const html = await response.text()
    assert.match(html, new RegExp(`<html[^>]*lang="${locale}"`), target)
    // The language picker is a menu: its button, showing this page's language, is in the
    // initial HTML, and the choices render when it opens.
    const pickers = [
      ...html.matchAll(
        new RegExp(`<button\\b[^>]*aria-haspopup="menu"[^>]*><span lang="${locale}">`, 'g')
      ),
    ]
    const navigationPage =
      [
        '/',
        '/use-cases',
        '/compare/multica',
        '/compare/raycast',
        '/changelog',
        '/affiliate',
        '/affiliate/terms',
        '/redeem',
      ].includes(path) ||
      path.startsWith('/affiliate/') ||
      path.startsWith('/redeem/')
    assert.equal(
      pickers.length,
      navigationPage ? 2 : 1,
      `${target}: language pickers are not duplicated`
    )
    assert.ok(
      !html.includes('Internal Server Error') &&
        !html.includes('Unhandled Runtime Error'),
      target
    )
    if (publicPages.includes(path)) {
      assert.deepEqual(
        canonical(html),
        [`https://www.enconvo.com${target}`],
        target
      )
      for (const alternate of [...config.locales, 'x-default'])
        assert.ok(
          html.includes(`hrefLang="${alternate}"`) ||
            html.includes(`hreflang="${alternate}"`),
          `${target}: ${alternate}`
        )
      if (!path.startsWith('/affiliate'))
        assert.equal(
          attribute(html, 'og:url'),
          `https://www.enconvo.com${target}`
        )
      assert.ok(!/<meta[^>]*name="robots"[^>]*content="[^"]*noindex/.test(html))
    } else
      assert.match(html, /name="robots" content="noindex(?:, follow)?"/, target)
    if (path === '/') {
      // The hero's platform row links Windows to its Beta download and marks it Beta.
      assert.ok(
        html.includes(`href="${localize('/download', locale)}#windows"`),
        `${target}: Windows download link`
      )
      assert.ok(html.includes(messages['Beta'] || 'Beta'), `${target}: Beta mark`)
      const structured = [
        ...html.matchAll(
          /<script[^>]*type="application\/ld\+json"[^>]*>([^<]+)<\/script>/g
        ),
      ]
        .map((m) => JSON.parse(m[1]))
        .find((j) => j['@graph'])['@graph']
      const page = structured.find((item) => item['@type'] === 'WebPage')
      const app = structured.find(
        (item) => item['@type'] === 'SoftwareApplication'
      )
      assert.equal(page.inLanguage, locale)
      assert.equal(page.url, `https://www.enconvo.com${target}`)
      const free = app.offers.find((offer) => offer.price === '0')
      assert.ok(free, `${target}: free tier offer`)
      assert.equal(free.priceCurrency, 'USD')
      assert.match(app.operatingSystem, /^macOS 14 or later\b/)
    }
    if (path === '/use-cases') {
      const structured = [
        ...html.matchAll(
          /<script[^>]*type="application\/ld\+json"[^>]*>([^<]+)<\/script>/g
        ),
      ]
        .map((m) => JSON.parse(m[1]))
        .find((j) => j['@type'] === 'ItemList')
      assert.ok(structured.itemListElement.length > 0)
      assert.equal(structured.itemListElement[0].item.inLanguage, locale)
      assert.ok(
        structured.itemListElement[0].item.url.startsWith(
          `https://www.enconvo.com${target}#`
        )
      )
    }
  }
  const missing = await fetch(
    new URL(localize('/page-that-does-not-exist', locale), base),
    { headers: { 'Accept-Language': 'en' } }
  )
  assert.equal(missing.status, 404)
  const missingHtml = await missing.text()
  assert.match(missingHtml, new RegExp(`<html[^>]*lang="${locale}"`))
  assert.ok(
    missingHtml.includes(messages['Page not found'] || 'Page not found')
  )
  assert.ok(missingHtml.includes(messages['Back to home'] || 'Back to home'))
  console.log(
    `PASS: ${locale} public/private/404 pages, initial HTML, metadata and structured data`
  )
}
const redirected = await fetch(new URL('/zh-CN/pricing?via=example', base), {
  redirect: 'manual',
})
assert.ok([307, 308].includes(redirected.status))
assert.match(redirected.headers.get('location'), /\/zh-CN.*#pricing/)
console.log('PASS: legacy pricing redirect retains the locale')

for (const locale of config.locales.filter((language) => language !== 'en')) {
  for (const path of [
    '/pay_success?success=true&from=trial_code&session_id=test-session',
    '/redeem/ABCD-EFGH-JKMN?canceled=true',
  ]) {
    const response = await fetch(new URL(path, base), {
      redirect: 'manual',
      headers: { Cookie: `NEXT_LOCALE=${locale}`, 'Accept-Language': 'en' },
    })
    assert.equal(response.status, 307)
    const target = new URL(response.headers.get('location'), base)
    assert.equal(target.pathname, `/${locale}${path.split('?')[0]}`)
    assert.equal(target.search, new URL(path, base).search)
    const restored = await fetch(target, {
      redirect: 'manual',
      headers: { Cookie: `NEXT_LOCALE=${locale}`, 'Accept-Language': 'en' },
    })
    assert.equal(
      restored.status,
      200,
      'Restored locale does not redirect again'
    )
  }
}
const normalPayment = await fetch(
  new URL('/pay_success?success=true&from=subscription', base),
  { redirect: 'manual', headers: { Cookie: 'NEXT_LOCALE=ko' } }
)
assert.equal(
  normalPayment.status,
  200,
  'Website checkout keeps its explicit return language'
)
const forgedCookie = await fetch(
  new URL('/pay_success?success=true&from=trial_code', base),
  { redirect: 'manual', headers: { Cookie: 'NEXT_LOCALE=invalid' } }
)
assert.equal(forgedCookie.status, 200)
console.log(
  'PASS: trial-code Worker success/cancel returns restore preferences, retain parameters and avoid redirect loops'
)

// ---- the language picker's rendered menu
// The menu's choices render only when it opens, so the initial HTML can't show them. Open the
// picker in headless Edge or Chrome, as a reader would, and check it offers every language at
// this page's address in that language, the current one marked, on the pages that carry it
// in the navigation and on a release page, whose path has the release in it.
// I18N_CHECK_BROWSER names the browser binary; I18N_CHECK_SKIP_MENU=1 skips this part.
if (process.env.I18N_CHECK_SKIP_MENU === '1')
  console.log('SKIP: rendered language menu (I18N_CHECK_SKIP_MENU=1)')
else await checkRenderedMenus()

async function checkRenderedMenus() {
  const { spawn } = await import('node:child_process')
  const { existsSync, mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const browser = [
    process.env.I18N_CHECK_BROWSER,
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/microsoft-edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((file) => file && existsSync(file))
  assert.ok(
    browser,
    'The rendered language menu check needs Edge or Chrome: set I18N_CHECK_BROWSER, or I18N_CHECK_SKIP_MENU=1 to skip it'
  )
  const changelog = await (
    await fetch(new URL('/changelog', base), {
      headers: { 'Accept-Language': 'en' },
    })
  ).text()
  const release = changelog.match(/href="(\/changelog\/[^"/?#]+)"/)?.[1]
  assert.ok(release, '/changelog links to a release page')
  const pages = ['/', '/changelog', release, '/affiliate/terms', '/privacy']

  const profile = mkdtempSync(join(tmpdir(), 'i18n-menu-'))
  const port = 9300 + Math.floor(Math.random() * 500)
  const child = spawn(
    browser,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--ignore-certificate-errors',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--mute-audio',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  )
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    let target
    for (let i = 0; i < 60 && !target; i++) {
      await sleep(250)
      target = await fetch(`http://127.0.0.1:${port}/json/list`)
        .then((response) => response.json())
        .then((list) => list.find((item) => item.type === 'page'))
        .catch(() => undefined)
    }
    assert.ok(target, `${browser} started`)
    const socket = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })
    let next = 0
    const pending = new Map()
    const waiting = new Set()
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data)
      if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id)
        pending.delete(message.id)
        if (message.error) reject(new Error(message.error.message))
        else resolve(message.result)
      } else for (const listener of waiting) listener(message)
    })
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++next
        pending.set(id, { resolve, reject })
        socket.send(JSON.stringify({ id, method, params }))
      })
    const evaluate = async (expression) =>
      (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))
        .result.value
    const loaded = () =>
      new Promise((resolve) => {
        const timer = setTimeout(() => done(), 30_000)
        const done = () => {
          clearTimeout(timer)
          waiting.delete(listener)
          resolve()
        }
        const listener = (message) =>
          message.method === 'Page.loadEventFired' && done()
        waiting.add(listener)
      })
    await send('Page.enable')
    await send('Network.enable')
    await send('Network.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (Macintosh) enconvo-i18n-check',
      acceptLanguage: 'en',
    })
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })
    let checked = 0
    for (const locale of config.locales) {
      for (const path of pages) {
        const address = localize(path, locale)
        // A visit to /de remembers German, which would send the next English page there.
        await send('Network.clearBrowserCookies')
        const load = loaded()
        await send('Page.navigate', { url: new URL(address, base).toString() })
        await load
        // Wait for hydration: the picker's button answers clicks only once React owns it.
        let box
        for (let i = 0; i < 40 && !box; i++) {
          await sleep(250)
          box = await evaluate(`(() => {
            const root = document.getElementById('__next')
            if (!root || !Object.keys(root).some((k) => k.startsWith('__reactContainer')))
              return null
            const button = [...document.querySelectorAll('button[aria-haspopup="menu"]')]
              .find((b) => b.querySelector('[lang]') && b.getBoundingClientRect().width > 0)
            if (!button) return null
            button.scrollIntoView({ block: 'center' })
            const r = button.getBoundingClientRect()
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
          })()`)
        }
        assert.ok(box, `${address}: a visible language picker`)
        for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
          await send('Input.dispatchMouseEvent', {
            type,
            x: box.x,
            y: box.y,
            button: 'left',
            buttons: type === 'mousePressed' ? 1 : 0,
            clickCount: type === 'mouseMoved' ? 0 : 1,
          })
        let items
        for (let i = 0; i < 20 && !items?.length; i++) {
          await sleep(100)
          items = await evaluate(`[...document.querySelectorAll('[role="menu"] a[hreflang]')]
            .map((a) => ({ language: a.getAttribute('hreflang'), href: a.getAttribute('href'),
              current: a.getAttribute('aria-current') === 'true', lang: a.lang }))`)
        }
        assert.deepEqual(
          items?.map((item) => item.language),
          config.locales,
          `${address}: the open menu offers every language, in order`
        )
        for (const item of items) {
          assert.equal(item.lang, item.language, `${address}: ${item.language} lang`)
          assert.equal(
            new URL(item.href, base).pathname,
            localize(path, item.language),
            `${address}: the ${item.language} choice leads to this page in ${item.language}`
          )
          assert.equal(
            item.current,
            item.language === locale,
            `${address}: only ${locale} is marked current`
          )
        }
        checked++
      }
    }
    // Each language's address for the release page is a real page in that language.
    for (const locale of config.locales) {
      const address = localize(release, locale)
      const response = await fetch(new URL(address, base), {
        headers: { 'Accept-Language': 'en' },
      })
      assert.equal(response.status, 200, address)
      assert.match(
        await response.text(),
        new RegExp(`<html[^>]*lang="${locale}"`),
        address
      )
    }
    socket.close()
    console.log(
      `PASS: the open language menu lists all ${config.locales.length} languages at this page's address on ${checked} pages (${pages.join(', ')} in every language)`
    )
  } finally {
    child.kill()
    await sleep(300)
    rmSync(profile, { recursive: true, force: true })
  }
}

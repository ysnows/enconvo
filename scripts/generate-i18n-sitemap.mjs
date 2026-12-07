// Writes public/sitemap.xml from the pages `next build` rendered. It runs right after the build
// (the `postbuild` script), before `opennextjs-cloudflare build` copies public/ into
// .open-next/assets. The file is a build output: it isn't committed, and the build stops when
// this fails, so a deploy never ships an old copy or none.
//
// A page is listed in every language the build rendered it in, when its HTML has no robots
// noindex and its canonical link names its own address. That reads the same decisions the pages
// make (the private and noindex routes in _app.tsx, and pages that mark themselves), so the
// sitemap can't drift from them, and a new static page or a new getStaticPaths path is listed
// without editing this file. Server-rendered pages have no HTML at build time and are left out;
// none of today's is meant for search.
//
// <lastmod> is the newest `dateModified` in the page's JSON-LD, or else the last commit that
// changed the page's file or a module only that page imports. Without git history (no git, or a
// shallow clone) it is left out rather than guessed.
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ERROR_ROUTES = new Set(['/404', '/500', '/_error'])

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function decode(value) {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&#x27;', "'")
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

function tags(html, name) {
  return [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'gi'))].map(
    ([, attributes]) =>
      Object.fromEntries(
        [...attributes.matchAll(/([\w:-]+)="([^"]*)"/g)].map(
          ([, key, value]) => [key.toLowerCase(), decode(value)]
        )
      )
  )
}

/** What a rendered page says about itself: noindex, its canonical address, its JSON-LD dates. */
export function readPage(html) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ''
  const noindex = tags(head, 'meta').some(
    (meta) =>
      /^(robots|googlebot)$/i.test(meta.name ?? '') &&
      /noindex/i.test(meta.content ?? '')
  )
  const canonical = tags(head, 'link').filter((link) =>
    (link.rel ?? '').split(/\s+/).includes('canonical')
  )
  let modified
  for (const [, json] of html.matchAll(
    /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi
  )) {
    const visit = (value) => {
      if (Array.isArray(value)) return value.forEach(visit)
      if (!value || typeof value !== 'object') return
      const date = Date.parse(value.dateModified)
      if (
        !Number.isNaN(date) &&
        (modified === undefined || date > Date.parse(modified))
      )
        modified = value.dateModified
      Object.values(value).forEach(visit)
    }
    try {
      visit(JSON.parse(json))
    } catch {
      // A block that isn't JSON says nothing about dates; search engines skip it too.
    }
  }
  return { noindex, canonical: canonical.map((link) => link.href), modified }
}

/** The page's address in `locale`, as the site's canonicalUrl() writes it. */
export function localizedPath(pagePath, locale, defaultLocale) {
  if (locale === defaultLocale) return pagePath
  return `/${locale}${pagePath === '/' ? '' : pagePath}`
}

/** Every HTML page the build rendered: `{ locale, pagePath, route, file }`. */
export function renderedPages(root, locales) {
  const server = path.join(root, '.next/server')
  const pagesManifest = readJson(path.join(server, 'pages-manifest.json'))
  const prerender = readJson(path.join(root, '.next/prerender-manifest.json'))
  const pages = new Map()
  const add = (address, route) => {
    const [, first, ...rest] = address.split('/')
    if (!locales.includes(first)) return
    const pagePath = `/${rest.join('/')}`
    const file = path.join(server, 'pages', `${address}.html`)
    if (existsSync(file))
      pages.set(address, {
        locale: first,
        pagePath,
        route: route ?? pagePath,
        file,
      })
  }
  // getStaticProps pages and the paths each getStaticPaths returned; srcRoute names the page file.
  for (const [address, entry] of Object.entries(prerender.routes ?? {}))
    add(address, entry.srcRoute)
  // Pages without data functions are prerendered too, and only the pages manifest lists them.
  for (const [address, file] of Object.entries(pagesManifest))
    if (file.endsWith('.html') && !pages.has(address)) add(address)
  const serverRendered = Object.entries(pagesManifest)
    .filter(
      ([route, file]) =>
        file.endsWith('.js') &&
        !route.startsWith('/_') &&
        !route.startsWith('/api/') &&
        !ERROR_ROUTES.has(route) &&
        ![...pages.values()].some((page) => page.route === route)
    )
    .map(([route]) => route)
  return { pages: [...pages.values()], serverRendered }
}

// ---- lastmod from git

const SOURCE_EXTENSIONS = [
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.json',
  '.mdx',
  '.md',
]

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(path.join(dir, entry.name))
      : SOURCE_EXTENSIONS.includes(path.extname(entry.name))
      ? [path.join(dir, entry.name)]
      : []
  )
}

function resolveImport(root, from, target) {
  if (!target.startsWith('@/') && !target.startsWith('.')) return null
  const base = target.startsWith('@/')
    ? path.join(root, 'src', target.slice(2))
    : path.resolve(path.dirname(from), target)
  return (
    [
      '',
      ...SOURCE_EXTENSIONS,
      ...SOURCE_EXTENSIONS.map((ext) => `/index${ext}`),
    ]
      .map((suffix) => base + suffix)
      .find(
        (file) =>
          SOURCE_EXTENSIONS.includes(path.extname(file)) && existsSync(file)
      ) ?? null
  )
}

/** The local modules `file` reaches through imports, itself included. Translations don't count. */
function reach(root, file, imports, seen = new Set()) {
  if (
    !file ||
    seen.has(file) ||
    file.includes(`${path.sep}src${path.sep}i18n${path.sep}`)
  )
    return seen
  seen.add(file)
  if (!imports.has(file)) {
    const source = readFileSync(file, 'utf8')
    imports.set(
      file,
      [
        ...source.matchAll(
          /(?:^|[^\w.])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[^\w.])import\s*\(?\s*['"]([^'"]+)['"]/g
        ),
      ].map(([, from, bare]) => resolveImport(root, file, from ?? bare))
    )
  }
  for (const target of imports.get(file)) reach(root, target, imports, seen)
  return seen
}

/**
 * Each route's own files: its page file and the modules no other page (or _app) imports. Shared
 * pieces such as the navigation or the footer change every page and say nothing about one.
 * A route that reaches a module reading other files at build time (the changelog and its
 * release pages read the release notes) gets null: its content changes without a commit to its
 * sources, so only its JSON-LD dateModified can date it, and without one it has no lastmod.
 */
export function routeSources(root, routes) {
  const pagesDir = path.join(root, 'src/pages')
  const pageFile = (route) => {
    const base = path.join(pagesDir, route === '/' ? 'index' : route.slice(1))
    return ['.tsx', '.ts', '.jsx', '.js']
      .flatMap((ext) => [base + ext, path.join(base, `index${ext}`)])
      .find((file) => existsSync(file))
  }
  const imports = new Map()
  const reached = new Map()
  for (const file of sourceFiles(pagesDir)) {
    const relative = path.relative(pagesDir, file)
    if (relative.startsWith(`api${path.sep}`) || /^_document\./.test(relative))
      continue
    reached.set(file, reach(root, file, imports))
  }
  const users = new Map()
  for (const files of reached.values())
    for (const file of files) users.set(file, (users.get(file) ?? 0) + 1)
  return new Map(
    routes.map((route) => {
      const file = pageFile(route)
      const all = file ? [...(reached.get(file) ?? [file])] : []
      const own = all.filter((f) => f === file || users.get(f) === 1)
      // Any reached module counts, shared ones too: the release pages and the changelog index
      // share the module that reads the notes, and a commit to the page file dates neither.
      const readsFiles = all.some((f) =>
        /from\s*['"](?:node:)?fs(?:\/promises)?['"]|require\(\s*['"](?:node:)?fs/.test(
          readFileSync(f, 'utf8')
        )
      )
      return [route, readsFiles ? null : own]
    })
  )
}

function git(root, args) {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
}

/** A function from files to their newest commit date, or null without full git history. */
export function gitDates(root) {
  try {
    if (git(root, ['rev-parse', '--is-shallow-repository']) !== 'false')
      return null
  } catch {
    return null
  }
  return (files) => {
    if (!files.length) return undefined
    const date = git(root, [
      'log',
      '-1',
      '--format=%cI',
      '--',
      ...files.map((f) => path.relative(root, f)),
    ])
    return date || undefined
  }
}

// ---- the file

function escapeXml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** The sitemap's entries: one per page and language, with its alternates and lastmod. */
export function sitemapEntries({
  root,
  locales,
  defaultLocale,
  dates = gitDates(root),
}) {
  const { pages, serverRendered } = renderedPages(root, locales)
  const listed = []
  const skipped = []
  for (const page of pages) {
    if (
      ERROR_ROUTES.has(page.route) ||
      page.route.startsWith('/_') ||
      page.route.startsWith('/api/')
    )
      continue
    const { noindex, canonical, modified } = readPage(
      readFileSync(page.file, 'utf8')
    )
    if (noindex) continue
    const expected = localizedPath(page.pagePath, page.locale, defaultLocale)
    if (canonical.length !== 1 || new URL(canonical[0]).pathname !== expected) {
      skipped.push(`${expected} (canonical: ${canonical.join(', ') || 'none'})`)
      continue
    }
    listed.push({ ...page, url: canonical[0], modified })
  }
  if (skipped.length)
    throw new Error(
      `These pages are indexable but their canonical link doesn't name the page itself. Give each one ` +
        `canonicalUrl() for its own path, or a robots noindex:\n  ${skipped.join(
          '\n  '
        )}`
    )
  const origins = new Set(listed.map((page) => new URL(page.url).origin))
  if (origins.size > 1)
    throw new Error(
      `Canonical links name more than one site: ${[...origins].join(', ')}`
    )

  const byPath = Map.groupBy
    ? Map.groupBy(listed, (page) => page.pagePath)
    : listed.reduce(
        (map, page) =>
          map.set(page.pagePath, [...(map.get(page.pagePath) ?? []), page]),
        new Map()
      )
  const sources = dates
    ? routeSources(root, [...new Set(listed.map((page) => page.route))])
    : new Map()
  const routeDates = new Map()
  const entries = []
  const pagePaths = [...byPath.keys()].sort((a, b) =>
    a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)
  )
  for (const pagePath of pagePaths) {
    const variants = byPath
      .get(pagePath)
      .sort((a, b) => locales.indexOf(a.locale) - locales.indexOf(b.locale))
    const alternates = variants.map((page) => ({
      hreflang: page.locale,
      href: page.url,
    }))
    const fallback = variants.find((page) => page.locale === defaultLocale)
    if (fallback) alternates.push({ hreflang: 'x-default', href: fallback.url })
    for (const page of variants) {
      let lastmod = page.modified
      if (!lastmod && dates) {
        if (!routeDates.has(page.route))
          routeDates.set(
            page.route,
            sources.get(page.route) ? dates(sources.get(page.route)) : undefined
          )
        lastmod = routeDates.get(page.route)
      }
      entries.push({
        loc: page.url,
        lastmod,
        alternates: variants.length > 1 ? alternates : [],
      })
    }
  }
  return { entries, serverRendered, withDates: Boolean(dates) }
}

export function sitemapXml(entries) {
  const urls = entries.map(({ loc, lastmod, alternates }) =>
    [
      '  <url>',
      `    <loc>${escapeXml(loc)}</loc>`,
      ...(lastmod ? [`    <lastmod>${escapeXml(lastmod)}</lastmod>`] : []),
      ...alternates.map(
        ({ hreflang, href }) =>
          `    <xhtml:link rel="alternate" hreflang="${escapeXml(
            hreflang
          )}" href="${escapeXml(href)}" />`
      ),
      '  </url>',
    ].join('\n')
  )
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`
}

export function writeSitemap(root) {
  const output = path.join(root, 'public/sitemap.xml')
  rmSync(output, { force: true })
  const { locales, defaultLocale } = readJson(
    path.join(root, 'src/i18n/config.json')
  )
  const { entries, serverRendered, withDates } = sitemapEntries({
    root,
    locales,
    defaultLocale,
  })
  const home = entries.find((entry) => new URL(entry.loc).pathname === '/')
  if (!home)
    throw new Error(
      'The homepage is missing from the sitemap: did `next build` run?'
    )
  writeFileSync(output, sitemapXml(entries))
  const pages = new Set(
    entries.map((entry) => entry.alternates.at(-1)?.href ?? entry.loc)
  )
  console.log(
    `Sitemap: ${entries.length} addresses for ${pages.size} pages, ` +
      (withDates
        ? `${entries.filter((entry) => entry.lastmod).length} with lastmod`
        : 'no lastmod (no full git history)') +
      (serverRendered.length
        ? `; server-rendered, not listed: ${serverRendered.join(', ')}`
        : '')
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    writeSitemap(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
    )
  } catch (error) {
    console.error(`Sitemap generation failed: ${error.message}`)
    process.exit(1)
  }
}

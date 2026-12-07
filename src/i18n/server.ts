import fs from 'fs/promises'
import path from 'path'
import type { GetServerSideProps, GetStaticProps } from 'next'
import { getLocale, type Locale, type Messages } from './locale'

type AssetsBinding = {
  fetch(input: Request): Promise<Response>
}

const I18N_ASSETS_ORIGIN = 'https://assets.local'
const isProd = () => process.env.NODE_ENV === 'production'

/**
 * Deterministic URL-safe filename for a route's pre-sliced catalog under public/i18n-data/<locale>/.
 * Kept in sync with scripts/generate-i18n-message-map.mjs.
 */
export function sliceFileName(pathname: string): string {
  if (!pathname || pathname === 'common') return 'common.json'
  if (pathname === '/') return 'index.json'
  const slug = pathname
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) =>
      segment
        .replace(/^\[\[\.\.\.(.+)\]\]$/, '_opt_$1')
        .replace(/^\[\.\.\.(.+)\]$/, '_rest_$1')
        .replace(/^\[(.+)\]$/, '_$1')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
    )
    .join('__')
  return `${slug || 'index'}.json`
}

function cloudflareAssets(): AssetsBinding | null {
  const g = globalThis as unknown as Record<symbol, unknown>
  for (const name of [
    '__cloudflare-context__',
    '__cloudflare-request-context__',
  ]) {
    const slot = g[Symbol.for(name)] as
      | {
          env?: { ASSETS?: AssetsBinding }
          getStore?: () => { env?: { ASSETS?: AssetsBinding } } | undefined
        }
      | undefined
    const ctx = typeof slot?.getStore === 'function' ? slot.getStore() : slot
    if (ctx?.env?.ASSETS && typeof ctx.env.ASSETS.fetch === 'function') {
      return ctx.env.ASSETS
    }
  }
  return null
}

// Isolate-lifetime caches in production: each route slice is fetched and parsed at most once per isolate.
const sliceCache = new Map<string, Promise<Messages>>()
let messageMapPromise: Promise<Record<string, string[]>> | null = null
const localeCatalogCache = new Map<Locale, Promise<Messages>>()

async function loadFromAssets(
  assets: AssetsBinding,
  language: Locale,
  file: string
): Promise<Messages | null> {
  let response = await assets.fetch(
    new Request(`${I18N_ASSETS_ORIGIN}/i18n-data/${language}/${file}`)
  )
  if (response.status === 404 && file !== 'common.json') {
    response = await assets.fetch(
      new Request(`${I18N_ASSETS_ORIGIN}/i18n-data/${language}/common.json`)
    )
  }
  if (!response.ok) return null
  return (await response.json()) as Messages
}

async function readMessageMapFromDisk(): Promise<Record<string, string[]>> {
  const read = async () =>
    JSON.parse(
      await fs.readFile(
        path.join(process.cwd(), 'src', 'i18n', 'message-map.json'),
        'utf8'
      )
    ) as Record<string, string[]>
  if (!isProd()) return read()
  messageMapPromise ??= read().catch((error) => {
    messageMapPromise = null
    throw error
  })
  return messageMapPromise
}

async function readCatalogFromDisk(language: Locale): Promise<Messages> {
  const read = async () =>
    JSON.parse(
      await fs.readFile(
        path.join(process.cwd(), 'src', 'i18n', 'messages', `${language}.json`),
        'utf8'
      )
    ) as Messages
  if (!isProd()) return read()
  let pending = localeCatalogCache.get(language)
  if (!pending) {
    pending = read().catch((error) => {
      localeCatalogCache.delete(language)
      throw error
    })
    localeCatalogCache.set(language, pending)
  }
  return pending
}

async function loadFromDisk(
  language: Locale,
  pathname: string
): Promise<Messages> {
  const [messageMap, all] = await Promise.all([
    readMessageMapFromDisk(),
    readCatalogFromDisk(language),
  ])
  const keys: string[] = messageMap[pathname] || messageMap.common || []
  return Object.fromEntries(
    keys.filter((key) => Object.hasOwn(all, key)).map((key) => [key, all[key]])
  )
}

async function loadSlice(
  language: Locale,
  pathname: string,
  file: string
): Promise<Messages> {
  const assets = cloudflareAssets()
  if (assets) {
    const fromAssets = await loadFromAssets(assets, language, file)
    if (fromAssets) return fromAssets
  }
  return loadFromDisk(language, pathname)
}

function cachedSlice(
  language: Locale,
  pathname: string,
  file: string
): Promise<Messages> {
  if (!isProd()) return loadSlice(language, pathname, file)
  // Keyed by the route pattern a page passes in, never the request's address: at most one entry
  // per page and locale. A failed load is dropped, so the next request tries again.
  const cacheKey = `${language}:${file}`
  let pending = sliceCache.get(cacheKey)
  if (!pending) {
    pending = loadSlice(language, pathname, file).catch((error) => {
      sliceCache.delete(cacheKey)
      throw error
    })
    sliceCache.set(cacheKey, pending)
  }
  return pending
}

export async function loadMessages(
  locale?: string,
  pathname = 'common'
): Promise<Messages> {
  const language = getLocale(locale)
  if (language === 'en') return {}
  const file = sliceFileName(pathname)
  try {
    return await cachedSlice(language, pathname, file)
  } catch (error) {
    // `next build` must stop on a catalog it can't read, or a locale ships in English unnoticed.
    if (process.env.NEXT_PHASE === 'phase-production-build') throw error
    // In the Worker the page still answers, in English, rather than an error page.
    console.error(
      `[i18n] ${language} messages for ${pathname} unavailable; rendering English`,
      error
    )
    return {}
  }
}

/**
 * A page's answer when its server props find nothing: status 404 and the page renders NotFoundView.
 * Use it instead of `{ notFound: true }`. On Cloudflare Workers (OpenNext 1.20, Next 15.5) Next
 * registers its 404 renderer under a different project folder key than the page looks it up by,
 * so `notFound` answers a bare "This page could not be found" instead of the site's 404 page.
 */
export function notFoundPage<P>(
  res: { statusCode: number; setHeader(name: string, value: string): unknown },
  props: P
): { props: P & { notFound: true } } {
  res.statusCode = 404
  res.setHeader('Cache-Control', 'private, no-store')
  return { props: { ...props, notFound: true } }
}

/** Preserve redirects and notFound responses from the owning page. */
export function withI18nProps<T extends (...args: any[]) => any>(
  loader: T,
  pathname: string
): T {
  return (async (context: any) => {
    const result = await loader(context)
    if (!('props' in result)) return result
    return {
      ...result,
      props: {
        ...(await result.props),
        i18nMessages: await loadMessages(context.locale, pathname),
      },
    }
  }) as T
}
export function i18nStaticProps(pathname: string): GetStaticProps {
  return async ({ locale }) => ({
    props: { i18nMessages: await loadMessages(locale, pathname) },
  })
}
export function i18nServerSideProps(pathname: string): GetServerSideProps {
  return i18nStaticProps(pathname) as GetServerSideProps
}

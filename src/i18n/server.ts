import type { GetServerSideProps, GetStaticProps } from 'next'
import { getLocale, type Messages } from './locale'
import messageMap from './message-map.json'

export async function loadMessages(
  locale?: string,
  pathname = 'common'
): Promise<Messages> {
  const language = getLocale(locale)
  if (language === 'en') return {}
  const all = (await import(`./messages/${language}.json`)).default as Messages
  const keys: string[] = messageMap[pathname] || messageMap.common
  return Object.fromEntries(
    keys.filter((key) => Object.hasOwn(all, key)).map((key) => [key, all[key]])
  )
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

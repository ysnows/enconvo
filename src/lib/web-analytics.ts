import { isUnlistedRoute } from '@/lib/page-privacy'

// Cloudflare Web Analytics: page load speed (Core Web Vitals) and visit counts, with no cookies and
// nothing stored in the browser, so it needs no consent. It runs only when the build has the site's
// token (NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN, from the Cloudflare dashboard's Web Analytics site),
// and never on the pages search engines skip (lib/page-privacy).

export const CF_WEB_ANALYTICS_TOKEN = (
  process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN || ''
).replace(/[^\w-]/g, '')

export const cfWebAnalyticsEnabled = CF_WEB_ANALYTICS_TOKEN !== ''

/**
 * The beacon's `data-cf-beacon` settings for a page (its route, `/share/[id]`), or null when the
 * beacon stays off. It measures only the page loads themselves (`spa: false`): following the
 * app's own navigations would carry it from a public page into the account and code pages.
 */
export function cfBeaconSettings(route: string | undefined): string | null {
  if (!cfWebAnalyticsEnabled || isUnlistedRoute(route)) return null
  return JSON.stringify({ token: CF_WEB_ANALYTICS_TOKEN, spa: false })
}

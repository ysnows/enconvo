// Cloudflare Web Analytics: page load speed (Core Web Vitals) and visit counts, with no cookies and
// nothing stored in the browser, so it needs no consent. It runs only when the build has the site's
// token (NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN, from the Cloudflare dashboard's Web Analytics site),
// and only on the public pages named below. The beacon reports the page's address, so a page whose
// path or query can carry an id, a code or an account's data (payouts, statements, the Grok Bot
// authorization, sign-in, invites, shares) never gets it: a new page stays off until it is added.

export const CF_WEB_ANALYTICS_TOKEN = (
  process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN || ''
).replace(/[^\w-]/g, '')

export const cfWebAnalyticsEnabled = CF_WEB_ANALYTICS_TOKEN !== ''

/** The page routes (as Next names them) that load the beacon. */
export const CF_BEACON_ROUTES: ReadonlySet<string> = new Set([
  '/',
  '/download',
  '/android',
  '/ltd',
  '/cloud-pricing',
  '/use-cases',
  '/compare/multica',
  '/compare/raycast',
  '/changelog',
  '/changelog/[slug]',
  '/affiliate',
  '/affiliate/terms',
  '/privacy',
  '/terms',
  '/cookies',
])

/**
 * The beacon's `data-cf-beacon` settings for a page (its route, `/changelog/[slug]`), or null when
 * the beacon stays off. It measures only the page loads themselves (`spa: false`): following the
 * app's own navigations would carry it from a public page into the account and code pages.
 */
export function cfBeaconSettings(route: string | undefined): string | null {
  if (!cfWebAnalyticsEnabled || !route || !CF_BEACON_ROUTES.has(route))
    return null
  return JSON.stringify({ token: CF_WEB_ANALYTICS_TOKEN, spa: false })
}

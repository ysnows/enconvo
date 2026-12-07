// Pages kept out of search and out of Cloudflare Web Analytics (_document): sign-in and account
// pages, and pages whose address carries a code, a token or someone's shared chat.

export const PRIVATE_ROUTES = new Set([
  '/account',
  '/login',
  '/login/apple',
  '/register',
  '/auth',
  '/auth/callback',
  '/auth/confirm',
  '/confirm-age',
  '/pay_success',
  '/cloud-points',
  '/reset_password',
  '/reset_password_send',
  '/affiliate/dashboard',
  '/affiliate/payouts/[id]',
  '/affiliate/statements/[year]',
  '/grokbot/connect',
])
// Placeholder and deep-link pages that should not compete in search.
export const NOINDEX_ROUTES = new Set([
  '/mcp/install',
  '/i/[code]',
  '/redeem',
  '/redeem/[code]',
  '/device',
  '/share/[id]',
  '/unsubscribe',
])

/** True for a route (router.pathname, `/share/[id]`) that search engines and analytics skip. */
export function isUnlistedRoute(route: string | undefined): boolean {
  return (
    !route ||
    PRIVATE_ROUTES.has(route) ||
    NOINDEX_ROUTES.has(route) ||
    route.startsWith('/components/')
  )
}

// The link-preview crawlers that credit a shared link to the page's og:url (src/pages/go).
const SHARE_CRAWLER = {
  type: 'header',
  key: 'user-agent',
  value: '.*(?:facebookexternalhit|Facebot|LinkedInBot).*',
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    // When the site was built. A page without its own render time judges a running sale at
    // this instant on its first render, so the server's HTML and the browser agree (Sale.tsx).
    SITE_BUILT_AT: String(Date.now()),
  },
  i18n: require('./src/i18n/config.json'),
  experimental: {
    scrollRestoration: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '*.githubusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'github.com',
      },
      {
        protocol: 'https',
        hostname: '*.enconvo.com',
      },
    ],
  },
  async headers() {
    return [
      {
        // Every page: only enconvo.com itself may frame it. A page someone else frames can have its buttons
        // clicked unseen (the device sign-in's Approve, account and billing actions), and a published Site at
        // <name>.site.enconvo.com counts as the same site, so SameSite cookies don't stop it. The blocks below
        // come later and so win for their pages, which allow no framing at all.
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        ],
      },
      {
        // The email unsubscribe page: no other site may frame its button, its address (which
        // carries the link's token until the page drops it) goes to no other site, and search
        // engines leave it out.
        source: '/unsubscribe',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex' },
        ],
      },
      {
        // Grok Bot's OAuth consent page: no other site may frame it, so its Approve can't be clicked unseen.
        source: '/grokbot/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        ],
      },
    ]
  },
  async rewrites() {
    // The Plugins store is the enconvo-app Worker's (envonvo.api.workers/enconvo-app/plugins.js),
    // which answers /<locale>/plugins in that language. A locale: false source names its locale,
    // and an address without one is the default locale's (/en/...).
    const store = 'https://app.enconvo.com'
    const lang = `:lang(${require('./src/i18n/config.json')
      .locales.filter((locale) => locale !== 'en')
      .join('|')})`
    return [
      { source: '/en/plugins', destination: `${store}/plugins`, locale: false },
      { source: '/en/plugins/:path*', destination: `${store}/plugins/:path*`, locale: false },
      { source: `/${lang}/plugins`, destination: `${store}/:lang/plugins`, locale: false },
      { source: `/${lang}/plugins/:path*`, destination: `${store}/:lang/plugins/:path*`, locale: false },
      // The PopBar extension icons the store shows.
      { source: '/en/popbar-extensions/icons/:path*', destination: `${store}/popbar-extensions/icons/:path*`, locale: false },
    ]
  },
  async redirects() {
    return [
      {
        // The More apps page was removed; old links land on the homepage.
        source: '/apps',
        destination: '/',
        permanent: true,
      },
      {
        source: '/cloud-plan',
        destination: '/cloud-pricing',
        permanent: true,
      },
      {
        // What people say is a section of the homepage. /love was a page of its own for a day.
        source: '/:page(love|testimonials)',
        destination: '/#testimonials',
        permanent: false,
      },
      {
        // Removed pages: /downloads was a copy of the privacy policy, /developer a
        // "Coming soon" placeholder and /payment an unused checkout sample.
        source: '/downloads',
        destination: '/download',
        permanent: true,
      },
      {
        source: '/developer',
        destination: 'https://docs.enconvo.ai',
        permanent: true,
      },
      {
        source: '/payment',
        destination: '/',
        permanent: true,
      },
      {
        // Plans live in the homepage pricing section; older links and
        // the login returnUrl still use /pricing.
        source: '/pricing',
        destination: '/#pricing',
        permanent: false,
      },
      {
        // Short Affiliate links for videos, podcasts and print: /go/kenmoo opens
        // /?via=kenmoo and /go/kenmoo/podcast adds the sub ID. Other query values
        // pass through. The patterns mirror the Worker's code and sub ID rules.
        // Facebook's and LinkedIn's crawlers get src/pages/go instead, whose og:url
        // keeps a shared post's link on the short link.
        source:
          '/go/:code([A-Za-z0-9][A-Za-z0-9_-]{2,31})/:sub([A-Za-z0-9][A-Za-z0-9_.-]{0,63})',
        missing: [SHARE_CRAWLER],
        destination: '/?via=:code&sub=:sub',
        permanent: false,
      },
      {
        source: '/go/:code([A-Za-z0-9][A-Za-z0-9_-]{2,31})',
        missing: [SHARE_CRAWLER],
        destination: '/?via=:code',
        permanent: false,
      },
    ]
  },
}

module.exports = nextConfig

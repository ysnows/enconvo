// The link-preview crawlers that credit a shared link to the page's og:url (src/pages/go).
const SHARE_CRAWLER = {
  type: 'header',
  key: 'user-agent',
  value: '.*(?:facebookexternalhit|Facebot|LinkedInBot).*',
}

// The site's languages besides English, the default, which has no prefix (src/i18n/config.json).
const OTHER_LOCALES = require('./src/i18n/config.json').locales.filter((locale) => locale !== 'en')

/**
 * The trial-code Worker sends Stripe's return to the existing English paths: /pay_success after a
 * purchase and /redeem/<code> after a cancel. A visitor who chose another language on the site (the
 * NEXT_LOCALE cookie) lands on that language's page instead. These are redirects, not middleware: on
 * Cloudflare Workers (OpenNext) middleware is handed the address with the cookie's language already
 * added, so it can't tell /pay_success from /ja/pay_success. A locale: false source matches the
 * address as requested, there and on Vercel. The query passes through to the destination.
 */
const TRIAL_CODE_RETURNS = ['', '/en'].flatMap((prefix) => {
  const chosen = { type: 'cookie', key: 'NEXT_LOCALE', value: `(?<lang>${OTHER_LOCALES.join('|')})` }
  return [
    {
      source: `${prefix}/pay_success`,
      has: [{ type: 'query', key: 'from', value: 'trial_code' }, chosen],
      destination: '/:lang/pay_success',
      locale: false,
      permanent: false,
    },
    {
      source: `${prefix}/redeem/:code`,
      has: [{ type: 'query', key: 'canceled', value: 'true' }, chosen],
      destination: '/:lang/redeem/:code',
      locale: false,
      permanent: false,
    },
  ]
})

const originOf = (url) => {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

// Powerful browser features the site never uses, turned off for its pages and anything they frame.
// Features it does use stay at the browser's default: autoplay and fullscreen (the hero videos and
// the YouTube players), clipboard-write, web-share and picture-in-picture.
const PERMISSIONS_POLICY = [
  'camera',
  'microphone',
  'geolocation',
  'payment',
  'usb',
  'serial',
  'hid',
  'bluetooth',
  'midi',
  'magnetometer',
  'display-capture',
  'screen-wake-lock',
  'idle-detection',
  'xr-spatial-tracking',
]
  .map((feature) => `${feature}=()`)
  .join(', ')

// Sent with every page and API response here, and with every static file in public/_headers, which
// the assets layer serves before the Worker runs (scripts/security-headers.test.mjs keeps the two
// alike). Only enconvo.com itself may frame a page: a page someone else frames can have its buttons
// clicked unseen (the device sign-in's Approve, account and billing actions), and a published Site at
// <name>.site.enconvo.com counts as the same site, so SameSite cookies don't stop it.
// includeSubDomains: every enconvo.com and enconvo.ai address in use answers over https (checked
// 2026-12-06).
const SECURITY_HEADERS = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains',
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
]

const CSP_REPORT_PATH = '/api/csp-report'
const CSP_REPORT_GROUP = 'csp-endpoint'

// Google Analytics and the Google Ads conversion tag, after consent (Google's CSP guide; the ad
// pings to country domains such as www.google.de can't be listed and will show up in reports).
const GOOGLE_TAG = {
  script: [
    'https://www.googletagmanager.com',
    'https://www.googleadservices.com',
    'https://www.google.com',
  ],
  ping: [
    'https://www.googletagmanager.com',
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://*.google.com',
    'https://*.doubleclick.net',
    'https://www.googleadservices.com',
    'https://pagead2.googlesyndication.com',
  ],
  frame: ['https://www.googletagmanager.com', 'https://*.doubleclick.net'],
}
// The X conversion pixel, after consent (lib/x-pixel): uwt.js and the pings it sends.
const X_PIXEL = {
  script: ['https://static.ads-twitter.com'],
  ping: [
    'https://t.co',
    'https://analytics.twitter.com',
    'https://analytics.x.com',
  ],
}
// Supabase Auth in the browser, and the Enconvo Worker (lib/worker-api, lib/cloud-pricing).
const API_ORIGINS = [
  originOf(process.env.NEXT_PUBLIC_SUPABASE_URL) || 'https://*.supabase.co',
  'https://api.enconvo.com',
  originOf(process.env.NEXT_PUBLIC_WORKER_API_ORIGIN),
  originOf(process.env.NEXT_PUBLIC_CLOUD_PRICING_API_ORIGIN),
]

// What the pages load. Inline scripts stay allowed: _document's visitor-OS script and the consent-gated
// Google tag and X pixel snippets are inline, and the pages are cached, so they can't carry a nonce.
const CSP_DIRECTIVES = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    "'unsafe-inline'",
    ...GOOGLE_TAG.script,
    ...X_PIXEL.script,
    // Turnstile (components/Turnstile) and Cloudflare Web Analytics (_document).
    'https://challenges.cloudflare.com',
    'https://static.cloudflareinsights.com',
  ],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': [
    "'self'",
    'data:',
    'blob:',
    // next.config.js images.remotePatterns: sign-in pictures and Enconvo's own hosts.
    'https://*.enconvo.com',
    'https://*.googleusercontent.com',
    'https://*.githubusercontent.com',
    'https://github.com',
    // Use case and changelog video thumbnails.
    'https://i.ytimg.com',
    ...GOOGLE_TAG.ping,
    ...X_PIXEL.ping,
  ],
  'media-src': ["'self'", 'blob:', 'https://*.enconvo.com'],
  'font-src': ["'self'", 'data:'],
  'connect-src': [
    "'self'",
    ...API_ORIGINS,
    ...GOOGLE_TAG.ping,
    ...X_PIXEL.ping,
    'https://challenges.cloudflare.com',
    'https://cloudflareinsights.com',
  ],
  'frame-src': [
    "'self'",
    // A shared chat's snapshot (share/[id]) and the YouTube players.
    'https://api.enconvo.com',
    'https://www.youtube-nocookie.com',
    'https://challenges.cloudflare.com',
    ...GOOGLE_TAG.frame,
  ],
  'worker-src': ["'self'", 'blob:'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'report-uri': [CSP_REPORT_PATH],
  'report-to': [CSP_REPORT_GROUP],
}

function contentSecurityPolicy(extra = {}) {
  return Object.entries(CSP_DIRECTIVES)
    .map(([name, sources]) => {
      const all = [
        ...new Set([...sources, ...(extra[name] || [])].filter(Boolean)),
      ]
      return [name, ...all].join(' ')
    })
    .join('; ')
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
    // Images are served as they are, with no resizing service: Cloudflare Workers has none built in
    // (the site moved there from Vercel), and every image next/image shows is under 50 KB.
    unoptimized: true,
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
        // Every page and API response (SECURITY_HEADERS). The blocks below come later and so win for
        // their pages. The Report-Only policy blocks nothing: browsers report what it would have
        // blocked to /api/csp-report, so the list can be checked before it is ever enforced.
        source: '/:path*',
        headers: [
          ...SECURITY_HEADERS,
          {
            key: 'Content-Security-Policy-Report-Only',
            value: contentSecurityPolicy(),
          },
          {
            key: 'Reporting-Endpoints',
            value: `${CSP_REPORT_GROUP}="${CSP_REPORT_PATH}"`,
          },
        ],
      },
      {
        // A shared chat's snapshot shows inside the page (srcdoc), under the page's policy, with the
        // pictures, media and styles of whatever the chat held.
        source: '/share/:id',
        headers: [
          {
            key: 'Content-Security-Policy-Report-Only',
            value: contentSecurityPolicy({
              'img-src': ['https:'],
              'media-src': ['https:'],
              'font-src': ['https:'],
              'style-src': ['https:'],
            }),
          },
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
        // The trial copy at test.enconvo.com stays out of search results; its pages' canonical links
        // already name www.enconvo.com.
        source: '/:path*',
        has: [{ type: 'host', value: 'test.enconvo.com' }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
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
    const lang = `:lang(${OTHER_LOCALES.join('|')})`
    return [
      // The addresses without a locale are listed too: on Cloudflare Workers (OpenNext) a
      // locale: false source sees the path as requested, with no default locale added to it.
      { source: '/plugins', destination: `${store}/plugins`, locale: false },
      { source: '/plugins/:path*', destination: `${store}/plugins/:path*`, locale: false },
      { source: '/popbar-extensions/icons/:path*', destination: `${store}/popbar-extensions/icons/:path*`, locale: false },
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
      ...TRIAL_CODE_RETURNS,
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

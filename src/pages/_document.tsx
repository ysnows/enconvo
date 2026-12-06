import { Head, Html, Main, NextScript } from 'next/document'

import { VISITOR_OS_SCRIPT } from '@/lib/visitor-os'
import { cfBeaconSettings } from '@/lib/web-analytics'

export default function Document(props) {
  let pageProps = props.__NEXT_DATA__?.props?.pageProps
  const beacon = cfBeaconSettings(props.__NEXT_DATA__?.page)

  // Touch screens jump to in-page anchors; smooth-scrolling the long homepage stutters on phones.
  return (
    <Html
      className="h-full bg-[#07080A] antialiased [font-feature-settings:'calt','kern','liga','ss03'] [@media(hover:hover)]:scroll-smooth"
      lang={props.__NEXT_DATA__?.locale || 'en'}
    >
      <Head>
        {/* Sets <html data-os> before the first paint, so the hero shows the visitor's Download. */}
        <script dangerouslySetInnerHTML={{ __html: VISITOR_OS_SCRIPT }} />
        {/* Cloudflare Web Analytics, when the build has its token (lib/web-analytics). */}
        {beacon && (
          <script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={beacon}
          />
        )}
      </Head>
      <body className="flex h-full flex-col">
        <Main {...pageProps} />
        <NextScript />
      </body>
    </Html>
  )
}

import 'focus-visible'
import '@/styles/tailwind.css'
import React, { useEffect } from 'react'
import { getLocale } from '@/i18n/locale'
import { I18nProvider } from '@/i18n/I18nProvider'
import { PageCorner } from '@/components/PageCorner'
import { LocaleMetadata } from '@/components/LocaleMetadata'
import Script from 'next/script'
import Head from 'next/head'
import { AppProps } from 'next/app'
import { SocialMetadata } from '@/components/SocialMetadata'
import { InviteToast } from '@/components/InviteToast'
import { AffiliateOfferToast } from '@/components/AffiliateOfferToast'
import { WelcomeOffer } from '@/components/WelcomeOffer'
import { useInviteAutoRedeem } from '@/lib/invite-auto-redeem'
import { useAffiliateJourney } from '@/lib/affiliate-journey-tracking'
import { useAnonymousCampaignVisit, useCampaignJourney } from '@/lib/campaign-journey-tracking'
import { X_PIXEL_SNIPPET, useXPixelDownloads } from '@/lib/x-pixel'
import { googleAdsEnabled, useGoogleAdsDownloads } from '@/lib/google-ads'
import { useWelcomeOfferAutoClaim } from '@/lib/welcome-offer-auto-claim'
import { useMarketingTracking } from '@/lib/marketing-tracking'
import { CookieConsent } from '@/components/CookieConsent'
import {
  GA_MEASUREMENT_ID,
  clearAnalyticsStorage,
  clearMarketingStorage,
} from '@/lib/cookie-consent'
import { useCookieConsent } from '@/lib/use-cookie-consent'
import { appleReturnParams } from '@/lib/apple-sign-in'
import { readLinkAddress } from '@/lib/unsubscribe'

const privateRoutes = new Set([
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
])
// Placeholder and deep-link pages that should not compete in search.
const noindexRoutes = new Set([
  '/mcp/install',
  '/i/[code]',
  '/redeem',
  '/redeem/[code]',
  '/device',
  '/share/[id]',
  '/unsubscribe',
])

// Pages the app opens for sign-in or a hand-off don't ask about cookies: nothing optional runs on
// them without a choice made elsewhere, and the footer's Cookie settings still open the banner.
const cookieBannerHiddenRoutes = new Set([
  ...Array.from(privateRoutes),
  '/device',
  '/share/[id]',
  '/unsubscribe',
])

const navigationRoutes = new Set([
  '/',
  '/use-cases',
  '/android',
  '/changelog',
  '/changelog/[slug]',
  '/affiliate',
  '/affiliate/dashboard',
  '/affiliate/terms',
  '/affiliate/payouts/[id]',
  '/affiliate/statements/[year]',
  '/i/[code]',
  '/redeem',
  '/redeem/[code]',
  '/device',
  '/share/[id]',
  '/unsubscribe',
])

// The unsubscribe page is a page of its own: no language picker, no offers, no ad pixel.
const UNSUBSCRIBE_ROUTE = '/unsubscribe'

const AppContent = ({ Component, pageProps, router }: AppProps) => {
  useEffect(() => {
    if (
      !router.isReady ||
      !['/login', '/reset_password'].includes(router.pathname) ||
      typeof router.query.language !== 'string'
    )
      return
    const locale = getLocale(router.query.language)
    if (locale !== router.locale)
      void router.replace(
        { pathname: router.pathname, query: router.query },
        router.asPath,
        { locale, scroll: false }
      )
  }, [router.isReady, router.query.language, router.locale])
  const { ready: consentReady, consent } = useCookieConsent()
  const analyticsAllowed = consentReady && consent?.analytics === true
  // The Worker returns Sign in with Apple to /login/apple with a handoff code in the address,
  // which Google Analytics would report as the page's location: it loads once the page drops it.
  const handoffInAddress =
    router.pathname === '/login/apple' &&
    typeof window !== 'undefined' &&
    appleReturnParams().has('handoff')
  // An email's Unsubscribe link carries its token in the address until the page takes it out.
  const unsubscribePage = router.pathname === UNSUBSCRIBE_ROUTE
  const linkTokenInAddress =
    unsubscribePage &&
    typeof window !== 'undefined' &&
    readLinkAddress(window.location).carried
  const marketingAllowed = consentReady && consent?.marketing === true
  const adsGranted = marketingAllowed && !unsubscribePage && googleAdsEnabled()
  // What a category stored before it was withdrawn, or before this site asked, goes.
  useEffect(() => {
    if (!consentReady) return
    if (!analyticsAllowed) clearAnalyticsStorage()
    if (!marketingAllowed) clearMarketingStorage()
  }, [consentReady, analyticsAllowed, marketingAllowed])
  useInviteAutoRedeem()
  useWelcomeOfferAutoClaim()
  useAffiliateJourney(marketingAllowed)
  useCampaignJourney(marketingAllowed)
  useAnonymousCampaignVisit(consentReady && !marketingAllowed)
  // Neither ad tag runs on the unsubscribe page.
  useXPixelDownloads(marketingAllowed && !unsubscribePage)
  useGoogleAdsDownloads(marketingAllowed && !unsubscribePage)
  useMarketingTracking(marketingAllowed)
  return (
    <>
      {/* Next's default viewport has no initial-scale. Without it Safari on the
          iPhone Duo can carry a zoom across a fold change and crop the page. */}
      <Head>
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1"
          key="viewport"
        />
      </Head>
      <SocialMetadata pathname={router.pathname} />
      <LocaleMetadata />
      {(privateRoutes.has(router.pathname) ||
        noindexRoutes.has(router.pathname) ||
        router.pathname.startsWith('/components/')) && (
        <Head>
          <meta name="robots" content="noindex, follow" />
        </Head>
      )}
      {/* Google Analytics loads only once the visitor allows analytics (lib/cookie-consent).
          Google signals stay off. Ad storage is granted only with marketing allowed, for the
          Google Ads conversion tag (lib/google-ads), which shares this gtag. */}
      {analyticsAllowed && !handoffInAddress && !linkTokenInAddress && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
            strategy="afterInteractive"
          />
          <Script id="google-analytics" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){window.dataLayer.push(arguments);}
              window['ga-disable-${GA_MEASUREMENT_ID}'] = false;
              gtag('consent', 'default', {
                analytics_storage: 'granted',
                ad_storage: '${adsGranted ? 'granted' : 'denied'}',
                ad_user_data: '${adsGranted ? 'granted' : 'denied'}',
                ad_personalization: 'denied'
              });
              gtag('set', 'linker', { domains: ['macworthy.com', 'enconvo.com'] });
              gtag('js', new Date());

              gtag('config', '${GA_MEASUREMENT_ID}', { allow_google_signals: false });
            `}
          </Script>
        </>
      )}

      {/* The X conversion pixel loads only once the visitor allows marketing (lib/x-pixel). */}
      {marketingAllowed && !unsubscribePage && (
        <Script id="x-pixel" strategy="afterInteractive">
          {X_PIXEL_SNIPPET}
        </Script>
      )}

      <PageCorner
        visible={
          !navigationRoutes.has(router.pathname) &&
          !router.pathname.startsWith('/go/')
        }
      >
        <Component {...pageProps} />
      </PageCorner>
      {!unsubscribePage && (
        <>
          <InviteToast />
          <AffiliateOfferToast />
          <WelcomeOffer />
        </>
      )}
      <CookieConsent
        ready={consentReady}
        consent={consent}
        hidden={
          cookieBannerHiddenRoutes.has(router.pathname) ||
          router.pathname.startsWith('/go/')
        }
      />
    </>
  )
}

export default function App(props: AppProps) {
  return (
    <I18nProvider messages={props.pageProps.i18nMessages}>
      <AppContent {...props} />
    </I18nProvider>
  )
}

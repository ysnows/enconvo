import { i18nStaticProps } from '@/i18n/server'
import { useI18n } from '@/i18n/I18nProvider'
import { canonicalUrl, localizePath } from '@/i18n/locale'
import Head from 'next/head'
import { Check, Download, Smartphone } from 'lucide-react'
import { Footer } from '@/components/Footer'
import {
  metaLabel,
  primaryButton,
  secondaryButton,
} from '@/components/landing-styles'
import { GooglePlayGlyph } from '@/components/GooglePlayGlyph'
import { SiteNav } from '@/components/SiteNav'
import {
  ANDROID_APP_APK_URL,
  ANDROID_APP_MIN_ANDROID_VERSION,
  ANDROID_APP_PLAY_URL,
  ANDROID_APP_QR,
  ANDROID_APP_VERSION,
} from '@/data/androidApp'
import { IPHONE_APP_TESTFLIGHT_URL } from '@/data/iphoneApp'
import { trackEvent } from '@/lib/analytics'

// Where the Android app is installed from: Google Play or the APK, how to
// sideload the APK, and how to pair. The homepage card, the QR codes and the desktop
// app's Connections card all lead here.

const STEPS = [
  {
    title: 'Get the app',
    body: "Tap Get it on Google Play and install Enconvo. If Google Play isn't an option on your phone, install the APK instead.",
  },
  {
    title: 'Open Enconvo',
    body: 'Open Enconvo on your phone. On Connect your computer, tap Scan pairing code.',
  },
  {
    title: 'Pair with your computer',
    body: "On your computer, open Enconvo Settings → Connections and click Show pairing code, or Pair another phone if a phone is already paired. Scan the code, and the phone signs in with your computer's Enconvo account.",
  },
]

const APK_STEPS = [
  'Tap Download APK on your phone. If your browser warns about the file type, choose Download anyway.',
  'Open the downloaded file. When Android asks, allow your browser to install unknown apps, then tap Install.',
]

const card = 'rounded-[10px] border border-hairline bg-surface-card p-6'

export default function AndroidPage() {
  const { t, locale } = useI18n()
  const versions = {
    version: ANDROID_APP_VERSION,
    android: ANDROID_APP_MIN_ANDROID_VERSION,
  }

  return (
    <>
      <Head>
        <title>{t('Android Companion App (Google Play & APK) | Enconvo')}</title>
        <meta
          name="description"
          content={t(
            'Download Enconvo for Android on Google Play or as an APK. Pair it with your Mac, Windows, or Linux computer for end-to-end encrypted mobile access to chats.'
          )}
        />
        <link
          rel="canonical"
          href={canonicalUrl('/android', locale)}
          key="canonical"
        />
      </Head>
      <div className="min-h-screen bg-canvas text-content">
        <SiteNav />
        <main className="mx-auto max-w-[1080px] px-4 pb-24 pt-32 sm:px-6 sm:pt-40 lg:px-12">
          <section className="flex items-center justify-between gap-12">
            <div className="min-w-0 max-w-2xl">
              <p className={metaLabel}>{t('Android companion app')}</p>
              <h1 className="mt-4 text-4xl font-semibold leading-tight sm:text-5xl sm:leading-[1.1]">
                {t('Enconvo for Android')}
              </h1>
              <p className="mt-5 text-base leading-7 text-content-body sm:text-lg sm:leading-8">
                {t(
                  'Enconvo for Android pairs with Enconvo on your Mac, Windows, or Linux computer over end-to-end encryption. Continue desktop agent tasks and projects from your phone, or start standalone phone chats before you pair.'
                )}
              </p>
              <div className="mt-8">
                <div className="flex flex-col gap-3 sm:flex-row">
                  <a
                    href={ANDROID_APP_PLAY_URL}
                    onClick={() =>
                      trackEvent('download_click', {
                        platform: 'android',
                        channel: 'google_play',
                        placement: 'android_page',
                      })
                    }
                    target="_blank"
                    rel="noreferrer"
                    className={`${primaryButton} w-full sm:w-auto`}
                  >
                    <GooglePlayGlyph className="h-4 w-4" />
                    {t('Get it on Google Play')}
                  </a>
                  <a
                    href={ANDROID_APP_APK_URL}
                    onClick={() =>
                      trackEvent('download_click', {
                        platform: 'android',
                        channel: 'apk',
                        placement: 'android_page',
                      })
                    }
                    className={`${secondaryButton} w-full sm:w-auto`}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {t('Download APK')}
                  </a>
                </div>
                <p className="mt-3 text-sm text-content-muted">
                  {t('Version {version} · Android {android} or later', versions)}
                </p>
                <p className="mt-2 text-sm leading-6 text-content-muted">
                  {t(
                    'The iPhone app on TestFlight and the Android app on Google Play are available in the Americas, Europe, the Middle East, Japan, Korea, and Southeast Asia. The Android APK installs anywhere.'
                  )}
                </p>
              </div>
            </div>

            <figure className="m-0 hidden flex-none flex-col items-center gap-3 md:flex">
              <svg
                viewBox={`0 0 ${ANDROID_APP_QR.size} ${ANDROID_APP_QR.size}`}
                shapeRendering="crispEdges"
                role="img"
                aria-label={t('QR code for the Enconvo Android download page')}
                className="h-[168px] w-[168px] rounded-[10px]"
              >
                <rect
                  width={ANDROID_APP_QR.size}
                  height={ANDROID_APP_QR.size}
                  fill="#fff"
                />
                <path d={ANDROID_APP_QR.path} fill="#07080a" />
              </svg>
              <figcaption className="max-w-[200px] text-center text-xs leading-5 text-content-muted">
                {t(
                  'On a computer? Scan with your Android phone to open this page there.'
                )}
              </figcaption>
            </figure>
          </section>

          <section id="install" className="mt-20 scroll-mt-28 sm:mt-24">
            <h2 className="text-2xl font-semibold sm:text-3xl">
              {t('How to install and pair Enconvo on Android')}
            </h2>
            <p className="mt-3 max-w-2xl text-base leading-7 text-content-muted">
              {t(
                'Install from Google Play for automatic updates or sideload the official APK, then pair with your computer in three steps.'
              )}
            </p>
            <ol className="mt-8 grid gap-3 lg:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className={`${card} p-5`}>
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-hairline-strong text-xs font-semibold text-content"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold leading-6">
                    {t(step.title)}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-content-muted">
                    {t(step.body)}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <section id="apk" className={`${card} mt-3 scroll-mt-28`}>
            <h2 className="text-lg font-semibold">
              {t('Install the Enconvo Android APK directly')}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-content-body">
              {t(
                "For phones without Google Play, or where Enconvo isn't listed there. Android asks once before it lets your browser install apps."
              )}
            </p>
            <ol className="mt-4 max-w-2xl list-decimal space-y-2 pl-5 text-sm leading-6 text-content-muted">
              {APK_STEPS.map((step) => (
                <li key={step}>{t(step)}</li>
              ))}
            </ol>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-content-muted">
              {t(
                'The APK checks for updates and installs them for you. You can also download the latest APK here and install it over the app you have.'
              )}
            </p>
          </section>

          <section className="mt-16 grid gap-3 md:grid-cols-2">
            <div className={card}>
              <h2 className="text-lg font-semibold">
                {t('Requirements for Android pairing')}
              </h2>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-content-body">
                {[
                  t(
                    'A Mac, Windows PC or Linux PC running Enconvo, signed in to your Enconvo account. Pairing signs the phone in to the same account.'
                  ),
                  t('An Android phone with Android {android} or later.', versions),
                  t(
                    "Internet on both devices. They don't have to share a Wi-Fi network."
                  ),
                ].map((item) => (
                  <li key={item} className="flex gap-3">
                    <Check
                      className="mt-1 h-4 w-4 flex-none text-signal-green"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-sm text-content-muted">
                {t("Don't have Enconvo on your computer yet?")}{' '}
                <a
                  href={localizePath('/download', locale)}
                  onClick={() =>
                    trackEvent('platform_link_click', {
                      platform: 'all',
                      placement: 'android_page',
                    })
                  }
                  className="font-medium text-content underline decoration-hairline-strong underline-offset-4 hover:decoration-content"
                >
                  {t('Download Enconvo for Mac, Windows, or Linux')}
                </a>
              </p>
            </div>

            <div className={`${card} flex flex-col`}>
              <h2 className="text-lg font-semibold">{t('On an iPhone?')}</h2>
              <p className="mt-4 text-sm leading-6 text-content-body">
                {t(
                  'The Enconvo iPhone app is in beta on TestFlight. It pairs with your computer the same way.'
                )}
              </p>
              <div className="mt-5 sm:mt-auto sm:pt-5">
                <a
                  href={IPHONE_APP_TESTFLIGHT_URL}
                  onClick={() =>
                    trackEvent('iphone_app_click', {
                      placement: 'android_page',
                    })
                  }
                  target="_blank"
                  rel="noreferrer"
                  className={`${secondaryButton} w-full sm:w-auto`}
                >
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                  {t('Join the TestFlight beta')}
                </a>
              </div>
            </div>
          </section>

        </main>
        <Footer />
      </div>
    </>
  )
}

export const getStaticProps = i18nStaticProps('/android')

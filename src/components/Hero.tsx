import { localizePath } from '@/i18n/locale'
import Link from 'next/link'
import { useI18n } from '@/i18n/I18nProvider'
import { I18nText } from '@/i18n/I18nText'
import styles from '@/styles/Home.module.css'
import { useEffect, useState } from 'react'
import { HeroDownloadMenu } from '@/components/HeroDownloadMenu'
import { SiteNav } from '@/components/SiteNav'
import { SalePill, useLifetimeSaleNow } from '@/components/Sale'
import { HeroShowcase } from '@/components/HeroShowcase'
import { HeroBackdrop } from '@/components/HeroBackdrop'
import { HeroLayout } from '@/components/home/HeroLayout'
import { trackEvent } from '@/lib/analytics'
import { ANDROID_APP_SECTION_ID } from '@/data/androidApp'
import { IPHONE_APP_SECTION_ID, MOBILE_APP_SECTION_ID } from '@/data/iphoneApp'
import {
  AppleLogoIcon,
  LinuxLogoIcon,
  WindowsLogoIcon,
} from '@/components/PlatformIcons'
import { sourceNames, type LoveSource } from '@/data/love'
import loveHome from '@/data/loveHome.json'

declare global {
  interface Window {
    endorsely_referral?: any
  }
}

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M11 18h2" />
    </svg>
  )
}

const heroPlatforms = [
  {
    os: 'mac',
    name: 'macOS',
    href: '/download#mac',
    beta: false,
    icon: <AppleLogoIcon className="h-[13px] w-[13px]" />,
  },
  {
    os: 'windows',
    name: 'Windows',
    href: '/download#windows',
    beta: true,
    icon: <WindowsLogoIcon className="h-3 w-3" />,
  },
  {
    os: 'linux',
    name: 'Linux',
    href: '/download#linux',
    beta: true,
    icon: <LinuxLogoIcon className="h-[13px] w-[13px]" />,
  },
  {
    os: 'ios',
    name: 'iPhone',
    href: `#${IPHONE_APP_SECTION_ID}`,
    beta: false,
    icon: <PhoneIcon className="h-3 w-3" />,
  },
  {
    os: 'android',
    name: 'Android',
    href: `#${ANDROID_APP_SECTION_ID}`,
    beta: false,
    icon: <PhoneIcon className="h-3 w-3" />,
  },
]

/** Above the headline when no sale runs: the Windows Beta, linked to its download. */
function WindowsBetaPill() {
  const { t, locale } = useI18n()
  return (
    <div className={styles.newsPillRow}>
      <a
        className={styles.newsPill}
        href={localizePath('/download#windows', locale)}
        onClick={() =>
          trackEvent('announcement_click', {
            target: 'windows_beta',
            placement: 'hero',
          })
        }
      >
        <b>
          <WindowsLogoIcon className="h-3 w-3" />
          {t('Beta')}
        </b>
        <span>{t('Enconvo now runs on Windows')}</span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </a>
    </div>
  )
}

export function Hero({
  macVersion,
  renderedAt,
}: {
  macVersion?: string
  /** When the static page was generated; it decides whether the first render shows a sale. */
  renderedAt: number
}) {
  const { t, locale } = useI18n()
  const sale = useLifetimeSaleNow(renderedAt)

  const [navElevated, setNavElevated] = useState(false)

  useEffect(() => {
    const updateNav = () => setNavElevated(window.scrollY > 24)
    updateNav()
    window.addEventListener('scroll', updateNav, { passive: true })
    window.addEventListener('pageshow', updateNav)
    return () => {
      window.removeEventListener('scroll', updateNav)
      window.removeEventListener('pageshow', updateNav)
    }
  }, [])

  return (
    <div
      className={`${styles.hero} relative overflow-hidden bg-canvas`}
      data-nav-elevated={navElevated}
      data-sale={sale ? 'true' : undefined}
    >
      <HeroLayout />
      <HeroBackdrop />
      {/* The hero makes room for the sale bar itself (data-sale in Home.module.css). */}
      <SiteNav renderedAt={renderedAt} reserveBar={false} />

      <div className={styles.heroContent}>
        <div className={styles.heroInner}>
          <div className="w-full">
            <div className={styles.heroCopy}>
              {sale ? <SalePill sale={sale} /> : <WindowsBetaPill />}
              <h1 className={styles.heroTitle}>
                <I18nText
                  source="The {assistant} you were promised."
                  values={{
                    assistant: (
                      <span className={styles.heroTitleAccent}>
                        {t('assistant')}
                      </span>
                    ),
                  }}
                />
              </h1>

              <p className={styles.heroDescription}>
                {t(
                  'Enconvo is an AI agent that lives across your computer and phone — it sees your screen, works inside your apps, and actually gets things done.'
                )}
              </p>

              <div className={styles.heroActions}>
                <HeroDownloadMenu macVersion={macVersion} />

                <a
                  href={localizePath(`#${MOBILE_APP_SECTION_ID}`, locale)}
                  onClick={() =>
                    trackEvent('mobile_app_click', { placement: 'hero' })
                  }
                  className={styles.browseButton}
                >
                  <svg
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <rect
                      x="6"
                      y="2"
                      width="12"
                      height="20"
                      rx="2.5"
                      strokeWidth={1.8}
                    />
                    <path
                      strokeLinecap="round"
                      strokeWidth={1.8}
                      d="M11 18h2"
                    />
                  </svg>
                  <span>{t('iPhone & Android app')}</span>
                </a>
              </div>
              {/* Every app Enconvo has, each a link; html[data-os] lights the visitor's own (Home.module.css). */}
              <div className={styles.platforms}>
                <span className={styles.platformsLabel}>
                  {t('Free to start on')}
                </span>
                {heroPlatforms.map((item) => (
                  <a
                    key={item.os}
                    href={localizePath(item.href, locale)}
                    data-os-chip={item.os}
                    className={styles.platformChip}
                    onClick={() =>
                      item.os === 'ios' || item.os === 'android'
                        ? trackEvent('mobile_app_click', {
                            platform: item.os,
                            placement: 'hero_platforms',
                          })
                        : trackEvent('platform_link_click', {
                            platform: item.os,
                            placement: 'hero_platforms',
                          })
                    }
                  >
                    {item.icon}
                    <span>{item.name}</span>
                    {item.beta ? (
                      <span className={styles.platformBeta}>{t('Beta')}</span>
                    ) : null}
                  </a>
                ))}
              </div>
              {/* One post from the "What people say" section, which the link scrolls to. */}
              <a
                href="#testimonials"
                onClick={() =>
                  trackEvent('love_cta_click', {
                    target: 'section',
                    placement: 'hero',
                  })
                }
                className={styles.heroProof}
              >
                <span className={styles.heroProofFaces} aria-hidden="true">
                  {loveHome.hero.faces.map((face) => (
                    <img
                      key={face}
                      src={face}
                      alt=""
                      width={24}
                      height={24}
                      decoding="async"
                    />
                  ))}
                </span>
                <span className={styles.heroProofQuote} lang="en">
                  “{loveHome.hero.quote}”
                </span>
                <span className={styles.heroProofBy}>
                  {t('{p0}, on {p1}', {
                    p0: loveHome.hero.name,
                    p1: sourceNames[loveHome.hero.source as LoveSource],
                  })}
                </span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14" />
                  <path d="m19 12-7 7-7-7" />
                </svg>
              </a>
            </div>

            <HeroShowcase />
          </div>
        </div>
      </div>
    </div>
  )
}

import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import { useRef, useState } from 'react'
import {
  ChevronDown,
  Feather,
  Globe2,
  Keyboard,
  Languages,
  Mic,
  Palette,
  Play,
  X,
} from 'lucide-react'
import { BrandLockup } from '@/components/BrandLockup'
import { GooglePlayGlyph } from '@/components/GooglePlayGlyph'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { AppleLogoIcon } from '@/components/PlatformIcons'
import { SocialCard } from '@/components/SocialMetadata'
import { ANDROID_APP_PLAY_URL } from '@/data/androidApp'
import { IPHONE_APP_TESTFLIGHT_URL } from '@/data/iphoneApp'
import { SITE_URL } from '@/data/siteMetadata'
import { useI18n } from '@/i18n/I18nProvider'
import { I18nText } from '@/i18n/I18nText'
import { i18nStaticProps } from '@/i18n/server'
import { trackEvent } from '@/lib/analytics'
import { reportCampaignDownload } from '@/lib/campaign-journey'
import { openCookieSettings } from '@/lib/cookie-consent'
import { trackXDownload } from '@/lib/x-pixel'
import styles from '@/styles/Keyboard.module.css'

const card = {
  title: 'Enconvo Keyboard for iPhone and Android | AI Edit',
  description:
    'Use AI Edit to rewrite messages right in your chat. Dictate with the space bar, translate replies and pick a keyboard skin.',
  image: `${SITE_URL}/og/keyboard-ai-edit-v1.jpg`,
  imageAlt:
    'AI Edit changes “Grab me a coffee.” to “Could you grab me a coffee?”',
}

const features = [
  {
    id: 'write',
    icon: Feather,
    label: 'AI Write',
    text: 'Select a sentence and tap the feather. Ask AI Edit to change the tone, then review the result before replacing your text.',
  },
  {
    id: 'voice',
    icon: Mic,
    label: 'Dictation',
    text: 'Hold the space bar to dictate. Choose Enconvo Cloud or a supported on-device model. To change an order, tap Correct by Voice and say “Make that oat milk.”',
  },
  {
    id: 'translate',
    icon: Languages,
    label: 'Translation',
    text: 'Choose a language, type your reply and check the translation before inserting it into the chat.',
  },
  {
    id: 'skins',
    icon: Palette,
    label: 'Keyboard skins',
    text: 'Try the soft green keys of Celadon or switch to Night Flight. Your shortcuts stay in the same place.',
  },
]

function Downloads({
  placement,
}: {
  placement: 'keyboard_hero' | 'keyboard_setup'
}) {
  const { t } = useI18n()
  function download(platform: 'ios' | 'android') {
    trackEvent('download_click', {
      placement,
      platform,
      channel: platform === 'ios' ? 'testflight' : 'google_play',
    })
    // The site's delegated campaign and X listeners match desktop downloads only.
    reportCampaignDownload()
    trackXDownload()
  }
  return (
    <div className={styles.downloads}>
      <a
        href={IPHONE_APP_TESTFLIGHT_URL}
        onClick={() => download('ios')}
        aria-label={`iPhone · ${t('Join the TestFlight beta')}`}
      >
        <AppleLogoIcon className="h-6 w-6" />
        <span>
          <small>iPhone · {t('Beta')}</small>TestFlight
        </span>
      </a>
      <a
        href={ANDROID_APP_PLAY_URL}
        onClick={() => download('android')}
        aria-label={`Android · ${t('Get it on Google Play')}`}
      >
        <GooglePlayGlyph className="h-6 w-6" />
        <span>
          <small>Android</small>Google Play
        </span>
      </a>
    </div>
  )
}

function Example() {
  const { t } = useI18n()
  return (
    <div className={styles.stage} dir="ltr">
      <div className={styles.product}>
        <div className={styles.rewrite}>
          <div className={styles.nib}>
            <Feather aria-hidden="true" />
          </div>
          <div>
            <del>{t('Grab me a coffee.')}</del>
            <p>{t('Could you grab me a coffee?')}</p>
          </div>
        </div>
        <Image
          src="/keyboard/celadon.webp"
          alt="Enconvo Keyboard · Celadon"
          width={1178}
          height={839}
          priority
        />
      </div>
    </div>
  )
}

function FeaturePreview() {
  const { t } = useI18n()
  const [active, setActive] = useState(features[0])
  return (
    <section
      id="features"
      className={styles.features}
      aria-label={t('Features')}
    >
      <div className={styles.choices}>
        <h2>{t('Inside the keyboard')}</h2>
        {features.map((feature) => {
          const selected = active === feature
          const Icon = feature.icon
          return (
            <div className={styles.feature} key={feature.id}>
              <h3>
                <button
                  type="button"
                  aria-expanded={selected}
                  aria-disabled={selected}
                  aria-controls={`about-${feature.id}`}
                  onClick={() => {
                    if (selected) return
                    setActive(feature)
                    trackEvent('keyboard_feature_view', { feature: feature.id })
                  }}
                >
                  <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                  {t(feature.label)}
                  <ChevronDown
                    className="ms-auto"
                    size={18}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div id={`about-${feature.id}`} hidden={!selected}>
                <p>{t(feature.text)}</p>
              </div>
            </div>
          )
        })}
      </div>
      <div className={styles.preview}>
        {features.map(({ id }) => (
          <Image
            key={id}
            src={`/keyboard/${id}.webp`}
            width={1178}
            height={id === 'translate' ? 1307 : 839}
            alt=""
            aria-hidden="true"
            data-active={id === active.id}
            className={id === 'translate' ? styles.portrait : undefined}
          />
        ))}
      </div>
    </section>
  )
}

export default function KeyboardPage() {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  function play() {
    dialog.current?.showModal()
    if (video.current) {
      video.current.currentTime = 0
      void video.current.play().catch(() => {
        /* Native controls remain available. */
      })
    }
  }
  return (
    <div className={styles.page}>
      <Head>
        <title>{t(card.title)}</title>
        <meta name="description" content={t(card.description)} />
      </Head>
      <SocialCard pathname="/keyboard" page={card} />
      <div className={styles.wrapper}>
        <header className={styles.header}>
          <Link
            href="/"
            aria-label={t('Enconvo home')}
            className="min-h-12 inline-flex items-center"
          >
            <BrandLockup size={20} tone="ink" />
          </Link>
          <nav className="flex items-center gap-6 sm:gap-8">
            <a href="#features" className="hidden sm:inline">
              {t('Features')}
            </a>
            <a href="#setup" className="hidden sm:inline">
              {t('Get started')}
            </a>
            <div className={styles.language}>
              <Globe2 size={16} aria-hidden="true" />
              <LanguageSwitcher look="touch" />
            </div>
          </nav>
        </header>
        <main>
          <section className={styles.hero}>
            <div className={styles.intro}>
              <p className={styles.kicker}>
                <Keyboard size={20} strokeWidth={1.6} aria-hidden="true" />
                Enconvo Keyboard
              </p>
              <h1>
                <I18nText
                  source="{edit} on your keyboard."
                  values={{ edit: <em>AI Edit</em> }}
                />
              </h1>
              <p className={styles.summary}>
                {t(
                  'Make a reply warmer or shorter without leaving your chat. Hold the space bar to type with your voice.'
                )}
              </p>
              <Downloads placement="keyboard_hero" />
              <button className={styles.play} onClick={play} type="button">
                <Play size={15} fill="currentColor" aria-hidden="true" />
                {t('Watch the demo')} <span>0:10</span>
              </button>
            </div>
            <Example />
          </section>
          <FeaturePreview />
          <section className={styles.setup} id="setup">
            <div>
              <h2>{t('Set up Enconvo Keyboard')}</h2>
              <p>
                {t(
                  'Install Enconvo, then open Settings → Keyboard in the app. Follow the guide to enable it and switch keyboards on your phone.'
                )}
              </p>
            </div>
            <Downloads placement="keyboard_setup" />
          </section>
        </main>
        <footer className={styles.footer}>
          <span>© Enconvo</span>
          <Link href="/privacy">{t('Privacy')}</Link>
          <Link href="/terms">{t('Terms')}</Link>
          <button onClick={openCookieSettings} type="button">
            {t('Cookie settings')}
          </button>
        </footer>
      </div>
      <dialog
        className={styles.dialog}
        ref={dialog}
        aria-label={t('Watch the demo')}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close()
        }}
        onClose={() => video.current?.pause()}
      >
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label={t('Close')}
        >
          <X size={22} />
        </button>
        <video
          ref={video}
          preload="none"
          playsInline
          controls
          src="/keyboard/ai-edit-v1.mp4"
          onPlay={() => trackEvent('keyboard_video_play')}
        >
          <track
            kind="captions"
            srcLang="en"
            label="English"
            src="/keyboard/ai-edit-en.vtt"
          />
        </video>
      </dialog>
    </div>
  )
}
export const getStaticProps = i18nStaticProps('/keyboard')

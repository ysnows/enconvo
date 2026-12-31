import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Feather, Globe2, Play, X } from 'lucide-react'
import { BrandLockup } from '@/components/BrandLockup'
import { Chapters, chapters } from '@/components/keyboard/Chapters'
import {
  BarDownloads,
  Downloads,
  DownloadSheet,
} from '@/components/keyboard/Downloads'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { SocialCard } from '@/components/SocialMetadata'
import { SITE_URL } from '@/data/siteMetadata'
import { useI18n } from '@/i18n/I18nProvider'
import { I18nText } from '@/i18n/I18nText'
import { i18nStaticProps } from '@/i18n/server'
import { trackEvent } from '@/lib/analytics'
import { openCookieSettings } from '@/lib/cookie-consent'
import styles from '@/styles/Keyboard.module.css'

const card = {
  title: 'Enconvo Keyboard for iPhone and Android | AI Edit',
  description:
    'Use AI Edit to rewrite messages right in your chat. Dictate with the space bar, translate replies and pick a keyboard skin.',
  image: `${SITE_URL}/og/keyboard-ai-edit-v1.jpg`,
  imageAlt:
    'AI Edit changes “Grab me a coffee.” to “Could you grab me a coffee?”',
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

const steps = [
  {
    title: 'Install Enconvo',
    text: 'The keyboard comes with the app.',
    android:
      'Open the downloaded file. When Android asks, allow your browser to install unknown apps, then tap Install.',
  },
  {
    title: 'Open Settings → Keyboard',
    text: 'The guide there turns it on with you.',
  },
  {
    title: 'Switch to Enconvo in a chat',
    text: 'Tap the feather, or hold the space bar.',
  },
]

/** Follows the scroll: the chapter being read, and whether the download buttons are in view. */
function useReading() {
  const [chapter, setChapter] = useState<string>()
  const [buttonsInView, setButtonsInView] = useState(true)
  useEffect(() => {
    const seen = new Set<string>()
    // A chapter is being read while it crosses a line in the upper part of the screen.
    const reading = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) {
            setChapter((now) => (now === target.id ? undefined : now))
            continue
          }
          setChapter(target.id)
          const feature = chapters.find(({ id }) => id === target.id)?.feature
          if (!feature || seen.has(feature)) continue
          seen.add(feature)
          trackEvent('keyboard_feature_view', { feature, trigger: 'scroll' })
        }
      },
      { rootMargin: '-35% 0px -65% 0px' }
    )
    for (const { id } of chapters) {
      const section = document.getElementById(id)
      if (section) reading.observe(section)
    }
    const inView = new Set<Element>()
    const buttons = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) inView.add(target)
        else inView.delete(target)
      }
      setButtonsInView(inView.size > 0)
    })
    for (const id of ['top', 'setup']) {
      const section = document.getElementById(id)
      if (section) buttons.observe(section)
    }
    return () => {
      reading.disconnect()
      buttons.disconnect()
    }
  }, [])
  return { chapter, buttonsInView }
}

function ChapterBar({ current }: { current?: string }) {
  const { t } = useI18n()
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // On a phone the names run past the edge: bring the current one into view, without
    // scrolling the page.
    const link = list.current?.querySelector<HTMLElement>('[aria-current]')
    if (!link || !list.current) return
    const outer = list.current.getBoundingClientRect()
    const inner = link.getBoundingClientRect()
    list.current.scrollBy({
      left: inner.left + inner.width / 2 - outer.left - outer.width / 2,
    })
  }, [current])
  return (
    <nav className={styles.bar} aria-label={t('Features')}>
      <div className={styles.wrapper}>
        <div className={styles.chapters} ref={list}>
          {chapters.map(({ id, label }) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={id === current ? 'location' : undefined}
            >
              {t(label)}
            </a>
          ))}
        </div>
        <BarDownloads />
      </div>
    </nav>
  )
}

export default function KeyboardPage() {
  const { t } = useI18n()
  const { chapter, buttonsInView } = useReading()
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  function play() {
    dialog.current?.showModal()
    if (video.current) {
      // A phone held upright gets the vertical cut, which fills its screen.
      const file = window.matchMedia(
        '(max-width: 640px) and (orientation: portrait)'
      ).matches
        ? '/keyboard/ai-edit-v2-portrait.mp4'
        : '/keyboard/ai-edit-v2.mp4'
      if (video.current.getAttribute('src') !== file) video.current.src = file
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
      <header className={`${styles.wrapper} ${styles.header}`}>
        <Link
          href="/"
          aria-label={t('Enconvo home')}
          className="inline-flex min-h-12 items-center"
        >
          <BrandLockup size={20} tone="ink" />
        </Link>
        <div className={styles.language}>
          <Globe2 size={16} aria-hidden="true" />
          <LanguageSwitcher look="touch" />
        </div>
      </header>
      <main>
        <section id="top" className={`${styles.wrapper} ${styles.hero}`}>
          <div>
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
              {t('Watch the demo')} <span>0:15</span>
            </button>
          </div>
          <Example />
        </section>
        <ChapterBar current={chapter} />
        <div className={styles.wrapper}>
          <Chapters />
          <section id="setup" className={styles.chapter}>
            <div className={styles.setup}>
              <div>
                <h2>{t('Get the keyboard.')}</h2>
                <p className={styles.summary}>
                  {t(
                    'Use it in your chats, mail and notes, on iPhone and Android.'
                  )}
                </p>
                <Downloads placement="keyboard_setup" />
              </div>
              <ol className={styles.steps}>
                {steps.map(({ title, text, android }, index) => (
                  <li key={title}>
                    <b aria-hidden="true">{index + 1}</b>
                    <div>
                      <h3>{t(title)}</h3>
                      <p>{t(text)}</p>
                      {android && (
                        <p>
                          <strong>Android</strong> · {t(android)}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>
      </main>
      <footer className={`${styles.wrapper} ${styles.footer}`}>
        <span>© Enconvo</span>
        <Link href="/privacy">{t('Privacy')}</Link>
        <Link href="/terms">{t('Terms')}</Link>
        <button onClick={openCookieSettings} type="button">
          {t('Cookie settings')}
        </button>
      </footer>
      <DownloadSheet shown={!buttonsInView} />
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
          onPlay={() => trackEvent('keyboard_video_play')}
        >
          <track
            kind="captions"
            srcLang="en"
            label="English"
            src="/keyboard/ai-edit-v2-en.vtt"
          />
        </video>
      </dialog>
    </div>
  )
}
export const getStaticProps = i18nStaticProps('/keyboard')

// Release notes as /changelog and /changelog/[slug] render them. The notes are English on every
// locale, so they carry lang="en".
import { useState } from 'react'
import clsx from 'clsx'

import { useI18n } from '@/i18n/I18nProvider'
import { trackEvent } from '@/lib/analytics'
import type { Entry, ReleaseVideo } from '@/lib/changelog/entries'

const CHANGE_VERB =
  /^(Added|Fixed|Resolved|Changed|Improved|Updated|Enhanced|Removed|Deprecated)\b/

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function formatInlineMarkdown(value: string) {
  return escapeHtml(value)
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer" class="text-signal-blue underline decoration-signal-blue/35 underline-offset-[3px] transition-colors hover:decoration-signal-blue">$1</a>'
    )
    .replace(
      /\*\*([^*]+)\*\*/g,
      '<strong class="font-semibold text-content">$1</strong>'
    )
    .replace(
      /`([^`]+)`/g,
      '<code class="rounded bg-white/[0.08] px-[5px] py-px font-mono text-[0.88em] text-content">$1</code>'
    )
}

function unescapeHtml(value: string) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Wraps query hits in <mark>, touching only text between tags so links,
// attributes, and entities stay intact.
export function markQuery(html: string, query: string) {
  if (!query) {
    return html
  }

  const pattern = new RegExp(`(${escapeRegExp(query)})`, 'gi')
  return html
    .split(/(<[^>]+>)/)
    .map((part) => {
      if (part.startsWith('<')) {
        return part
      }

      return unescapeHtml(part)
        .split(pattern)
        .map((piece, index) =>
          index % 2
            ? `<mark class="rounded-[3px] bg-signal-yellow/[0.26] px-px text-content">${escapeHtml(
                piece
              )}</mark>`
            : escapeHtml(piece)
        )
        .join('')
    })
    .join('')
}

export function richText(value: string, query: string) {
  return { __html: markQuery(formatInlineMarkdown(value), query) }
}

export function changeItemHtml(item: string, query: string) {
  const verb = item.match(CHANGE_VERB)?.[1]
  if (!verb) {
    return richText(item, query)
  }

  return {
    __html: `<span class="font-medium text-content">${verb}</span>${markQuery(
      formatInlineMarkdown(item.slice(verb.length)),
      query
    )}`,
  }
}

export function ReleaseTag({ tone }: { tone: 'latest' | 'beta' }) {
  const { t } = useI18n()

  return (
    <span className="inline-flex items-center gap-[7px] whitespace-nowrap text-[12.5px] font-medium text-content-muted">
      <span
        aria-hidden="true"
        className={clsx(
          'h-1.5 w-1.5 rounded-full',
          tone === 'latest'
            ? 'bg-signal-green shadow-[0_0_0_3px_rgba(89,212,153,0.15)]'
            : 'bg-signal-yellow shadow-[0_0_0_3px_rgba(255,197,51,0.15)]'
        )}
      />
      {tone === 'latest' ? t('Latest') : t('Beta')}
    </span>
  )
}

// The release video card follows the Dynamic Island: opaque near-black with a
// hairline stroke, an aurora along the bottom edge, a small uppercase status
// label, and one white capsule as the primary action. YouTube loads only after
// the click, so the page stays light and the card never shows YouTube's chrome.
export function ReleaseVideoPlayer({
  video,
  version,
}: {
  video: ReleaseVideo | null
  version?: string
}) {
  const { t } = useI18n()
  const [playing, setPlaying] = useState(false)
  const [poster, setPoster] = useState<'maxresdefault' | 'hqdefault'>(
    'maxresdefault'
  )

  if (!video) {
    return null
  }

  const play = () => {
    trackEvent('changelog_video_play', { video: video.id, version })
    setPlaying(true)
  }

  return (
    <div className="relative mt-6 overflow-hidden rounded-[22px] bg-gradient-to-b from-black to-[#0B0B10] p-[5px] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] ring-1 ring-inset ring-white/[0.07]">
      <div className="relative aspect-video overflow-hidden rounded-[17px] bg-black">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
            title={video.title}
            className="absolute inset-0 h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            onClick={play}
            aria-label={`${t('Play')} ${video.title}`}
            className="group absolute inset-0 block h-full w-full cursor-pointer text-left focus-visible:outline-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://i.ytimg.com/vi/${video.id}/${poster}.jpg`}
              width={1280}
              height={720}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setPoster('hqdefault')}
              className="absolute inset-0 h-full w-full object-cover opacity-40 blur-[1.5px] transition duration-700 ease-out group-hover:scale-[1.02] group-hover:opacity-55 group-hover:blur-0"
            />
            <span
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.15),rgba(0,0,0,0.78)_75%)]"
            />
            <span
              aria-hidden="true"
              className="cl-aurora pointer-events-none absolute -bottom-16 left-1/2 h-32 w-[92%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(87,193,255,0.55),transparent),radial-gradient(closest-side,rgba(150,110,255,0.5),transparent),radial-gradient(closest-side,rgba(255,150,80,0.38),transparent)] bg-[length:45%_100%,45%_100%,40%_100%] bg-[position:0%_50%,50%_50%,100%_50%] bg-no-repeat blur-2xl"
            />
            <span className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <span className="text-[11px] font-semibold uppercase tracking-[0.32em] text-[#B9B5D6]">
                {t("What's new")}
              </span>
              <span className="mt-3 text-[22px] font-semibold leading-tight text-white sm:text-[28px]">
                {version ? `Enconvo ${version}` : video.title}
              </span>
              <span className="mt-6 inline-flex h-11 items-center gap-2.5 rounded-full bg-white pl-4 pr-5 text-[15px] font-semibold text-black shadow-[0_8px_24px_-8px_rgba(255,255,255,0.35)] transition duration-300 group-hover:scale-[1.04] group-focus-visible:ring-2 group-focus-visible:ring-white/60 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-black">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  className="h-3.5 w-3.5 fill-current"
                >
                  <path d="M4 2.6v10.8a.8.8 0 0 0 1.2.7l8.9-5.4a.8.8 0 0 0 0-1.4L5.2 1.9A.8.8 0 0 0 4 2.6Z" />
                </svg>
                {t('Play video')}
              </span>
            </span>
          </button>
        )}
      </div>
    </div>
  )
}

export function ReleaseNotes({
  entry,
  query,
  headingLevel = 'h3',
}: {
  entry: Pick<Entry, 'intro' | 'highlights' | 'sections'>
  query: string
  headingLevel?: 'h2' | 'h3'
}) {
  const SectionHeading = headingLevel
  return (
    <div lang="en">
      {entry.intro && (
        <p
          className="mb-7 text-[16px] leading-[1.75] text-content-body [overflow-wrap:anywhere]"
          dangerouslySetInnerHTML={richText(entry.intro, query)}
        />
      )}
      {entry.highlights.length > 0 && (
        <div className="grid gap-[18px]">
          {entry.highlights.map((highlight, index) => (
            <p
              key={index}
              className="text-[16px] leading-[1.7] text-content-muted [overflow-wrap:anywhere]"
              dangerouslySetInnerHTML={richText(highlight, query)}
            />
          ))}
        </div>
      )}
      {entry.sections.length > 0 && (
        <div className="mt-2">
          {entry.sections.map((section, index) => (
            <section
              key={`${section.title}-${index}`}
              className="mt-8 first:mt-6"
            >
              <SectionHeading
                className="mb-3 text-[15px] font-semibold leading-[1.4] text-content"
                dangerouslySetInnerHTML={richText(section.title, query)}
              />
              {section.lede && (
                <p
                  className="-mt-1 mb-3 text-[14px] text-content-muted"
                  dangerouslySetInnerHTML={richText(section.lede, query)}
                />
              )}
              <ul className="grid gap-3">
                {section.items.map((item, itemIndex) => (
                  <li
                    key={itemIndex}
                    className="relative pl-5 text-[15px] leading-[1.7] text-content-body [overflow-wrap:anywhere] before:absolute before:left-[5px] before:top-[0.78em] before:h-1 before:w-1 before:rounded-full before:bg-content-ash"
                    dangerouslySetInnerHTML={changeItemHtml(item, query)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

// Rules both changelog pages share. Kept in its own component so styled-jsx does not tag the
// pages' elements.
export function ReleasePageStyles() {
  return (
    <style jsx global>
      {`
        .cl-page {
          --cl-ease: cubic-bezier(0.22, 1, 0.36, 1);
        }
        .cl-page :focus-visible {
          outline: 2px solid #57c1ff;
          outline-offset: 3px;
          border-radius: 4px;
        }
        .cl-page input:focus-visible {
          outline: none;
        }
        /* The video card's aurora breathes like the Dynamic Island's. */
        @keyframes cl-aurora-breathe {
          0%,
          100% {
            opacity: 0.7;
          }
          50% {
            opacity: 1;
          }
        }
        .cl-aurora {
          animation: cl-aurora-breathe 4.8s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .cl-aurora {
            animation: none;
          }
        }
      `}
    </style>
  )
}

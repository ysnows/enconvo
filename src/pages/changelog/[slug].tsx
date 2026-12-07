import type { GetStaticPaths, GetStaticProps } from 'next'
import Head from 'next/head'
import { ArrowLeft } from 'lucide-react'

import {
  ReleaseNotes,
  ReleasePageStyles,
  ReleaseTag,
  ReleaseVideoPlayer,
} from '@/components/changelog/ReleaseNotes'
import { Footer } from '@/components/Footer'
import { SiteNav } from '@/components/SiteNav'
import { useI18n } from '@/i18n/I18nProvider'
import {
  canonicalUrl,
  localizePath,
  locales,
  openGraphLocales,
} from '@/i18n/locale'
import { withI18nProps } from '@/i18n/server'
import { formatDate, type Entry } from '@/lib/changelog/entries'
import { loadChangelog } from '@/lib/changelog/source'

interface Neighbor {
  id: string
  version: string
  headline: string
}

interface ReleasePageProps {
  entry: Entry
  newer: Neighbor | null
  older: Neighbor | null
}

const IMAGE = 'https://www.enconvo.com/og/enconvo-changelog-v2.jpg'

function neighbor(entry: Entry | undefined): Neighbor | null {
  return entry
    ? { id: entry.id, version: entry.version, headline: entry.headline }
    : null
}

function NeighborLink({
  release,
  label,
  className,
}: {
  release: Neighbor
  label: string
  className?: string
}) {
  const { locale } = useI18n()

  return (
    <a
      href={localizePath(`/changelog/${release.id}`, locale)}
      className={`duration-[250ms] group block rounded-[14px] border border-hairline px-4 py-3.5 transition-colors hover:border-white/20 hover:bg-white/[0.03] ${
        className ?? ''
      }`}
    >
      <span className="text-[12.5px] text-content-ash">{label}</span>
      <span className="mt-1 block text-[15px] font-medium text-content">
        Enconvo {release.version}
      </span>
      <span
        lang="en"
        className="mt-0.5 block truncate text-[13.5px] text-content-muted"
      >
        {release.headline}
      </span>
    </a>
  )
}

/** One stable release's notes at /changelog/<slug>, the page search engines index for it. */
export default function ReleasePage({ entry, newer, older }: ReleasePageProps) {
  const { t, locale } = useI18n()

  const path = `/changelog/${entry.id}`
  const title = t('Enconvo {p0} Release Notes', { p0: entry.version })
  const description = t('What’s new in Enconvo {p0}: {p1}', {
    p0: entry.version,
    p1: entry.summary ? `${entry.headline} · ${entry.summary}` : entry.headline,
  })
  const imageAlt = t(
    'Enconvo release timeline showing new features, improvements, and bug fixes across Mac and desktop updates.'
  )

  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="description" content={description} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'TechArticle',
              headline: title,
              description,
              url: canonicalUrl(path, locale),
              inLanguage: locale,
              // The release date. An entry can be edited later (a video added a day after),
              // and nothing records when, so there is no dateModified and no sitemap lastmod.
              datePublished: entry.date,
              image: IMAGE,
              publisher: {
                '@type': 'Organization',
                name: 'Enconvo',
                url: 'https://www.enconvo.com/',
              },
            }).replace(/</g, '\\u003c'),
          }}
        />
        <link
          rel="canonical"
          href={canonicalUrl(path, locale)}
          key="canonical"
        />
        {locales.map((language) => (
          <link
            key={`alternate-${language}`}
            rel="alternate"
            hrefLang={language}
            href={canonicalUrl(path, language)}
          />
        ))}
        <link
          rel="alternate"
          hrefLang="x-default"
          href={canonicalUrl(path, 'en')}
          key="alternate-default"
        />
        <meta property="og:type" content="article" key="og:type" />
        <meta property="og:site_name" content="Enconvo" key="og:site_name" />
        <meta
          property="og:locale"
          content={openGraphLocales[locale]}
          key="og:locale"
        />
        <meta
          property="og:url"
          content={canonicalUrl(path, locale)}
          key="og:url"
        />
        <meta property="og:title" content={title} key="og:title" />
        <meta
          property="og:description"
          content={description}
          key="og:description"
        />
        <meta property="og:image" content={IMAGE} key="og:image" />
        <meta property="og:image:width" content="1200" key="og:image:width" />
        <meta property="og:image:height" content="630" key="og:image:height" />
        <meta property="og:image:alt" content={imageAlt} key="og:image:alt" />
        <meta
          name="twitter:card"
          content="summary_large_image"
          key="twitter:card"
        />
        <meta name="twitter:site" content="@enconvo_ai" key="twitter:site" />
        <meta name="twitter:title" content={title} key="twitter:title" />
        <meta
          name="twitter:description"
          content={description}
          key="twitter:description"
        />
        <meta name="twitter:image" content={IMAGE} key="twitter:image" />
        <meta
          name="twitter:image:alt"
          content={imageAlt}
          key="twitter:image:alt"
        />
      </Head>
      <div className="cl-page min-h-screen overflow-x-clip bg-canvas text-content">
        <SiteNav />

        <main className="mx-auto max-w-[1120px] px-4 pb-[120px] pt-32 sm:px-8 sm:pt-40">
          <a
            href={localizePath(`/changelog#${entry.id}`, locale)}
            className="duration-[250ms] inline-flex items-center gap-1.5 text-[14px] text-content-muted transition-colors hover:text-content"
          >
            <ArrowLeft
              aria-hidden="true"
              className="h-3.5 w-3.5 rtl:rotate-180"
            />
            {t('All releases')}
          </a>

          <article className="mt-10 grid gap-y-3 md:grid-cols-[148px_minmax(0,640px)] md:gap-x-12 lg:grid-cols-[176px_minmax(0,640px)] lg:gap-x-[72px]">
            <div className="text-[13.5px] tabular-nums text-content-muted md:pt-[3px] md:text-content-body">
              <time dateTime={entry.date}>
                {formatDate(entry.date, 'long', locale)}
              </time>
            </div>

            <div>
              <div className="mb-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[13.5px] text-content-muted">
                <span>{entry.title}</span>
                {entry.latest && <ReleaseTag tone="latest" />}
              </div>
              <h1
                lang="en"
                className="text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] text-content [overflow-wrap:anywhere] [text-wrap:balance] sm:text-[40px]"
              >
                {entry.headline}
              </h1>
              <ReleaseVideoPlayer video={entry.video} version={entry.version} />
              <div className="mt-8">
                <ReleaseNotes entry={entry} query="" headingLevel="h2" />
              </div>

              {(newer || older) && (
                <nav
                  aria-label={t('All releases')}
                  className="mt-16 grid gap-3 border-t border-hairline pt-8 sm:grid-cols-2"
                >
                  {newer && (
                    <NeighborLink release={newer} label={t('Newer release')} />
                  )}
                  {older && (
                    <NeighborLink
                      release={older}
                      label={t('Older release')}
                      className="sm:col-start-2 sm:text-end"
                    />
                  )}
                </nav>
              )}
            </div>
          </article>
        </main>

        <Footer />
      </div>
      <ReleasePageStyles />
    </>
  )
}

export const getStaticPaths: GetStaticPaths = async () => {
  const { stable } = await loadChangelog()
  return {
    paths: locales.flatMap((locale) =>
      stable.map((entry) => ({ params: { slug: entry.id }, locale }))
    ),
    // Every release is built; any other version answers the site's 404 page.
    fallback: false,
  }
}

export const getStaticProps: GetStaticProps<ReleasePageProps> = withI18nProps(
  async ({ params }: { params?: { slug?: string } }) => {
    const { stable } = await loadChangelog()
    const index = stable.findIndex((entry) => entry.id === params?.slug)
    if (index < 0) {
      return { notFound: true }
    }

    return {
      props: {
        entry: stable[index],
        newer: neighbor(stable[index - 1]),
        older: neighbor(stable[index + 1]),
      },
    }
  },
  '/changelog/[slug]'
)

import { withI18nProps } from '@/i18n/server'
import { useI18n } from '@/i18n/I18nProvider'
import { canonicalUrl } from '@/i18n/locale'
import Head from 'next/head'
import styles from '@/styles/Home.module.css'

import { Faqs } from '@/components/Faqs'
import { Footer } from '@/components/Footer'
import { Hero } from '@/components/Hero'
import { Pricing } from '@/components/Pricing'
import { AlwaysWithYou } from '@/components/home/AlwaysWithYou'
import { FeatureGrid } from '@/components/home/FeatureGrid'
import { Love } from '@/components/home/Love'
import { ModelFreedom } from '@/components/home/ModelFreedom'
import { OpenPlatform } from '@/components/home/OpenPlatform'
import { useSectionEffects } from '@/components/home/useSectionEffects'
import { heroTabs } from '@/data/heroShowcase'
import { faqPageStructuredData } from '@/data/faqs'
import { SITE_DESCRIPTION } from '@/data/siteMetadata'
import { getHomepageStructuredData, jsonLd } from '@/data/structuredData'

const TITLE = 'Desktop AI Assistant & Agent (Mac, Windows, Linux) | Enconvo'
const DESCRIPTION = SITE_DESCRIPTION

export default function Home({ renderedAt }: { renderedAt: number }) {
  const { t, locale } = useI18n()

  const sectionEffectsRef = useSectionEffects()
  return (
    <div className={styles.page} ref={sectionEffectsRef}>
      <Head>
        <title>{t(TITLE)}</title>
        <meta name="description" content={t(DESCRIPTION)} />
        <link
          rel="canonical"
          href={canonicalUrl('/', locale)}
          key="canonical"
        />
        {/* The first video's poster is the largest paint on desktop. React 18 knows no
            fetchPriority prop, so the lowercase attribute goes through as is. */}
        <link
          rel="preload"
          as="image"
          href={heroTabs[0].subScenes[0].media?.poster}
          {...{ fetchpriority: 'high' }}
        />
        <link rel="preconnect" href="https://file.enconvo.com" />
        <meta
          name="robots"
          content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLd(
              getHomepageStructuredData(
                locale,
                t,
                renderedAt,
                faqPageStructuredData(canonicalUrl('/', locale), locale, t)
              )
            ),
          }}
        />
      </Head>

      <a href="#main-content" className={styles.skipLink}>
        {t('Skip to content')}
      </a>
      <main id="main-content" tabIndex={-1}>
        <Hero renderedAt={renderedAt} />
        <FeatureGrid />
        <ModelFreedom />
        <OpenPlatform />
        <AlwaysWithYou />
        <Love />
        <Pricing renderedAt={renderedAt} />
        <Faqs />
      </main>
      <Footer />
    </div>
  )
}

// Regenerated hourly so the license prices in the HTML follow their schedule.
export const getStaticProps = withI18nProps(
  async () => ({
    props: { renderedAt: Date.now() },
    revalidate: 3600,
  }),
  '/'
)

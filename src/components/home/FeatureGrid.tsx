import { I18nText } from '@/i18n/I18nText'
import { useI18n } from '@/i18n/I18nProvider'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { UseCaseGallery } from '@/components/UseCaseGallery'
import { useCases } from '@/data/useCases'
import { newestFirst } from '@/lib/useCaseDiscovery'
import styles from '@/styles/Discovery.module.css'

// The same catalogue as /use-cases, previewed six cards at a time, so a new
// walkthrough shows up here as soon as it's added.
const catalogue = newestFirst(useCases)
const PREVIEW_COUNT = 6

export function FeatureGrid() {
  const { t, locale } = useI18n()

  return (
    <section
      id="features"
      aria-labelledby="discovery-title"
      className={styles.section}
    >
      <div className={styles.container}>
        <div className={styles.heading}>
          <div>
            <p className={styles.eyebrow}>{t('AI workflows in action')}</p>
            <h2 id="discovery-title">
              {t('Automate writing, research, and Mac tasks with AI')}
            </h2>
            <p className={styles.intro}>
              {t(
                'Watch how Enconvo handles real desktop work across Mac apps, spreadsheets, email, and documents in short video walkthroughs.'
              )}
            </p>
          </div>
          <Link href="/use-cases" className={styles.allLink}>
            {t('Explore all walkthroughs ')}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <UseCaseGallery items={catalogue} limit={PREVIEW_COUNT} />
        <div className={styles.footnote}>
          <p>
            {t(
              'Includes 100+ built-in AI tools for writing, web search, OCR, translation, and document Q&A.'
            )}
          </p>
          <p>
            <I18nText
              source={'Extend them with {p0}.'}
              values={{
                p0: <a href="#platform">{t('plugins, skills & workflows')}</a>,
              }}
            />
          </p>
        </div>
      </div>
    </section>
  )
}

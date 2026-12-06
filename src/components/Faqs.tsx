import { useI18n } from '@/i18n/I18nProvider'
import styles from '@/styles/Home.module.css'
import { Container } from '@/components/Container'
import { faqs } from '@/data/faqs'

export function Faqs() {
  const { t, locale } = useI18n()

  return (
    <section id="faq" aria-labelledby="faq-title" className={styles.section}>
      <Container
        className={`${styles.sectionContainer} ${styles.faqLayout} relative`}
      >
        <div
          className={`${styles.sectionHeading} ${styles.faqHeading}`}
          data-reveal
        >
          <h2
            id="faq-title"
            className="font-display text-3xl tracking-tight text-content sm:text-4xl"
          >
            {t('Frequently asked questions')}
          </h2>
          <p className="mt-4 text-lg tracking-tight text-content-muted">
            {t(
              'Direct answers on what Enconvo does, supported Mac, Windows, Linux, and mobile platforms, pricing, local offline models, and data privacy.'
            )}
          </p>
        </div>
        <ul role="list" className={styles.faqList}>
          {faqs.map((column, columnIndex) => (
            <li key={columnIndex} data-reveal>
              <ul role="list" className="flex flex-col">
                {column.map((faq, faqIndex) => (
                  <li
                    key={faqIndex}
                    className={`${styles.faqItem} group relative`}
                  >
                    <h3 className="font-display text-lg leading-7 text-content transition-colors group-hover:text-signal-blue">
                      {t(faq.question)}
                    </h3>
                    <p className="mt-4 text-sm text-content-muted transition-colors group-hover:text-content-body">
                      {t(faq.answer)}
                    </p>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  )
}

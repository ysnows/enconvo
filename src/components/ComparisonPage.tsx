import Head from 'next/head'
import { I18nText } from '@/i18n/I18nText'
import { useI18n } from '@/i18n/I18nProvider'
import { canonicalUrl, localizeDocsUrl, localizePath } from '@/i18n/locale'
import { Footer } from '@/components/Footer'
import { SiteNav } from '@/components/SiteNav'
import { SocialCard } from '@/components/SocialMetadata'
import type { Claim, Comparison } from '@/data/compare/types'
import { SITE_URL } from '@/data/siteMetadata'
import { brandImage } from '@/data/socialMetadata'
import { trackEvent } from '@/lib/analytics'
import styles from '@/styles/Comparison.module.css'

const SUPPORT_EMAIL = 'support@enconvo.com'
/** Keeps the source numbers on the line of the word they follow. */
const NBSP = '\u00a0'

type Side = 'enconvo' | 'other'

export function ComparisonPage({ comparison }: { comparison: Comparison }) {
  const { t, locale } = useI18n()
  const { other, rows, note, sources } = comparison
  const names: Record<Side, string> = { enconvo: 'Enconvo', other }
  const sides: Side[] = ['enconvo', 'other']
  // One running number over both products, in the order the lists below show them.
  const list = sides.flatMap((side) =>
    Object.entries(sources[side]).map(([key, url]) => ({ side, key, url }))
  )
  const numberOf = (side: Side, key: string) =>
    list.findIndex((source) => source.side === side && source.key === key) + 1
  const checked = new Intl.DateTimeFormat(locale, {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(comparison.checked))

  const references = (side: Side, keys: string[]) =>
    keys.map((key) => {
      const number = numberOf(side, key)
      return (
        <a
          key={key}
          href={`#source-${number}`}
          className={styles.reference}
          aria-label={t('Source {number}', { number })}
        >
          {number}
        </a>
      )
    })
  const cell = (side: Side, claim: Claim) => (
    <td role="cell" data-product={names[side]}>
      <span>
        {t(claim.text)}
        {NBSP}
        {references(side, claim.sources)}
      </span>
    </td>
  )

  return (
    <>
      <Head>
        <title>{t(comparison.title)}</title>
        <meta name="description" content={t(comparison.description)} />
        <link
          rel="canonical"
          href={canonicalUrl(comparison.route, locale)}
          key="canonical"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebPage',
              name: t(comparison.name),
              description: t(comparison.description),
              url: canonicalUrl(comparison.route, locale),
              inLanguage: locale,
              dateModified: comparison.checked,
            }).replace(/</g, '\\u003c'),
          }}
        />
      </Head>
      <SocialCard
        pathname={comparison.route}
        page={{
          title: comparison.title,
          description: comparison.description,
          image: `${SITE_URL}${brandImage.image}`,
          imageAlt: brandImage.imageAlt,
        }}
      />
      <div className={styles.page}>
        <a href="#comparison" className={styles.skip}>
          {t('Skip to the comparison')}
        </a>
        <SiteNav />
        <main id="comparison" tabIndex={-1} className={styles.container}>
          <header className={styles.hero}>
            <h1>{t(comparison.name)}</h1>
            <p className={styles.answer}>{t(comparison.answer)}</p>
            <p className={styles.disclosure}>
              <I18nText
                source={
                  'This page is by Enconvo, so read it with that in mind. What it says about {product} comes from {product}’s own pages, read on {date}.'
                }
                values={{ product: other, date: checked }}
              />
            </p>
          </header>

          <div className={styles.choices}>
            {[
              { name: other, reasons: comparison.chooseOther },
              { name: 'Enconvo', reasons: comparison.chooseEnconvo },
            ].map(({ name, reasons }) => (
              <section key={name}>
                <h2>{t('Choose {product} if', { product: name })}</h2>
                <ul>
                  {reasons.map((reason) => (
                    <li key={reason}>{t(reason)}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <section className={styles.section}>
            <h2 id="side-by-side">{t('Side by side')}</h2>
            {/* The rows turn into blocks on a phone, which drops the table's own roles. */}
            <table
              role="table"
              aria-labelledby="side-by-side"
              className={styles.table}
            >
              <thead role="rowgroup">
                <tr role="row">
                  <td role="cell" />
                  <th role="columnheader" scope="col">
                    Enconvo
                  </th>
                  <th role="columnheader" scope="col">
                    {other}
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {rows.map((row) => (
                  <tr key={row.topic} role="row">
                    <th role="rowheader" scope="row">
                      {t(row.topic)}
                    </th>
                    {cell('enconvo', row.enconvo)}
                    {cell('other', row.other)}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className={styles.section}>
            <h2>{t(note.heading)}</h2>
            <p className={styles.text}>
              {t(note.text)}
              {NBSP}
              {sides.map((side) =>
                references(
                  side,
                  note.sources.filter((key) => key in sources[side])
                )
              )}
            </p>
            <div className={styles.actions}>
              <a
                href={localizePath('/download', locale)}
                onClick={() =>
                  trackEvent('platform_link_click', {
                    platform: 'all',
                    placement: 'comparison',
                  })
                }
                className={styles.download}
              >
                {t('Download Enconvo free')}
              </a>
              <a
                href={localizePath('/#pricing', locale)}
                className={styles.pricing}
              >
                {t('Pricing')}
              </a>
            </div>
          </section>

          <section className={styles.section}>
            <h2>{t('Sources')}</h2>
            <p className={styles.text}>
              {t(
                'The numbers above link to these pages. Products change, so check them before you decide.'
              )}
            </p>
            <div className={styles.sources}>
              {sides.map((side) => (
                <div key={side}>
                  <h3>{names[side]}</h3>
                  <ol start={numberOf(side, Object.keys(sources[side])[0])}>
                    {list
                      .filter((source) => source.side === side)
                      .map((source) => {
                        const href = source.url.startsWith('/')
                          ? localizePath(source.url, locale)
                          : localizeDocsUrl(source.url, locale)
                        return (
                          <li
                            key={source.key}
                            id={`source-${numberOf(side, source.key)}`}
                          >
                            <a href={href} dir="ltr">
                              {source.url
                                .replace(/^\//, 'enconvo.com/')
                                .replace(/^https:\/\/(www\.)?/, '')}
                            </a>
                          </li>
                        )
                      })}
                  </ol>
                </div>
              ))}
            </div>
            <p className={styles.text}>
              <I18nText
                source={
                  'Is something here out of date or wrong? Write to {email}.'
                }
                values={{
                  email: (
                    <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
                  ),
                }}
              />
            </p>
          </section>
        </main>
        <Footer />
      </div>
    </>
  )
}

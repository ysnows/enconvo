import { I18nText } from '@/i18n/I18nText'
import { useI18n } from '@/i18n/I18nProvider'
import { localizeDocsUrl, localizePath } from '@/i18n/locale'
import Link from 'next/link'

import { Container } from '@/components/Container'
import { BrandLockup } from '@/components/BrandLockup'
import { DISCORD_INVITE } from '@/data/love'
import { trackEvent } from '@/lib/analytics'
import { openCookieSettings } from '@/lib/cookie-consent'

type FooterLink = {
  name: string
  href: string
  /** Off for pages whose data or auth bundle is too large to fetch on sight (hover still prefetches). */
  prefetch?: boolean
  /** Plain anchor for routes rewritten to another Worker (not a Next.js page). */
  rewrite?: boolean
}

// The nav keeps the few links a visitor needs first; the rest of the site lives here. Plugins and
// the Affiliate program left the nav for these columns. The names are the English catalog keys.
const columns: { title: string; links: FooterLink[] }[] = [
  {
    title: 'Product',
    links: [
      { name: 'Features', href: '/#features' },
      { name: 'Use Cases', href: '/use-cases' },
      { name: 'Plugins', href: '/plugins', rewrite: true },
      { name: 'Testimonials', href: '/#testimonials' },
      { name: 'Pricing', href: '/#pricing' },
      // The release notes are 470 KB of page data that every homepage visit fetched on reaching the footer.
      { name: 'Releases', href: '/changelog', prefetch: false },
    ],
  },
  {
    title: 'Resources',
    links: [
      { name: 'Docs', href: 'https://docs.enconvo.ai/' },
      { name: 'Enconvo vs Multica', href: '/compare/multica' },
      { name: 'Enconvo vs Raycast', href: '/compare/raycast' },
      { name: 'Discord', href: DISCORD_INVITE },
      { name: 'X', href: 'https://twitter.com/enconvo_ai' },
    ],
  },
  {
    title: 'Partners',
    // Avoid prefetching /affiliate's Supabase + portal bundle on every public page visit.
    links: [{ name: 'Affiliate program', href: '/affiliate', prefetch: false }],
  },
  {
    title: 'Legal',
    links: [
      { name: 'Privacy Policy', href: '/privacy' },
      { name: 'Terms of Service', href: '/terms' },
      { name: 'Cookie Policy', href: '/cookies' },
    ],
  },
]

const linkClass =
  'inline-flex min-h-[44px] items-center text-sm text-content-body transition-colors hover:text-content sm:min-h-[28px]'

export function Footer() {
  const { t, locale } = useI18n()

  return (
    <footer className="border-t border-hairline bg-canvas">
      <Container>
        <div className="flex flex-wrap justify-between gap-12 pb-10 pt-14">
          <div className="flex max-w-[360px] flex-[1_1_280px] flex-col items-start gap-4">
            <Link
              href={localizePath('/', locale)}
              aria-label={t('Enconvo home')}
              className="flex items-center"
            >
              <BrandLockup size={20} wordmarkClassName="text-content" />
            </Link>
            <p className="text-sm leading-relaxed text-content-muted">
              {t(
                'Native AI assistant and agent for Mac, Windows, and Linux. Free forever on your own API keys.'
              )}
            </p>
            <a
              href={localizePath('/download', locale)}
              onClick={() =>
                trackEvent('platform_link_click', {
                  platform: 'all',
                  placement: 'footer',
                })
              }
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-white bg-gradient-to-b from-white to-[#edf2f5] px-[18px] text-sm font-semibold text-canvas shadow-[inset_0_1px_0_#fff,0_0_0_1px_rgba(255,255,255,.12)] transition-shadow hover:shadow-[inset_0_1px_0_#fff,0_0_0_1px_rgba(255,255,255,.24),0_4px_24px_rgba(180,217,239,.18)] [@media(forced-colors:active)]:border [@media(forced-colors:active)]:border-[ButtonText]"
            >
              {t('Download Enconvo free')}
              <svg
                aria-hidden="true"
                className="h-3.5 w-3.5 rtl:-scale-x-100"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </a>
          </div>

          <div className="grid flex-[2_1_560px] grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-8">
            {columns.map((column) => (
              <nav key={column.title} aria-label={t(column.title)}>
                <h2 className="text-[13px] font-semibold text-content">
                  {t(column.title)}
                </h2>
                <ul className="mt-2 flex flex-col sm:mt-3 sm:gap-1.5">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      {link.href.startsWith('http') ? (
                        <a
                          href={localizeDocsUrl(link.href, locale)}
                          target="_blank"
                          rel="noreferrer"
                          className={linkClass}
                        >
                          {t(link.name)}
                        </a>
                      ) : link.rewrite ? (
                        <a
                          href={localizePath(link.href, locale)}
                          className={linkClass}
                        >
                          {t(link.name)}
                        </a>
                      ) : (
                        <Link
                          href={localizePath(link.href, locale)}
                          prefetch={link.prefetch}
                          className={linkClass}
                        >
                          {t(link.name)}
                        </Link>
                      )}
                    </li>
                  ))}
                  {column.title === 'Legal' ? (
                    <li>
                      <button
                        type="button"
                        onClick={openCookieSettings}
                        className={linkClass}
                      >
                        {t('Cookie settings')}
                      </button>
                    </li>
                  ) : null}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-hairline py-6 text-[13px] text-content-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            <I18nText
              source={'Copyright © {p0} THE GREAT LIONHEART PTE. LTD. All rights reserved.'}
              values={{ p0: new Date().getFullYear() }}
            />
          </p>
          <Link
            href={localizePath('/download', locale)}
            prefetch={false}
            className="transition-colors hover:text-content-body"
          >
            macOS · Windows · Linux · iPhone · Android
          </Link>
        </div>
      </Container>
    </footer>
  )
}

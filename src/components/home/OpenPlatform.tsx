import { useI18n } from '@/i18n/I18nProvider'
import { PlatformVisual } from './SectionVisuals'
import styles from '@/styles/Home.module.css'
import { Plug, Puzzle, Sparkles, Workflow } from 'lucide-react'
import { Container } from '@/components/Container'

const PILLARS = [
  {
    icon: Plug,
    title: 'MCP Servers',
    body: 'Connect any Model Context Protocol server over HTTP, SSE, or stdio to use its tools across every Enconvo chat and agent.',
  },
  {
    icon: Puzzle,
    title: '80+ Open-Source Plugins',
    body: 'Install built-in and community extensions for web search, OCR, media, and documents. Every Enconvo extension is open source on GitHub.',
  },
  {
    icon: Sparkles,
    title: 'Skills',
    body: 'Save repeatable instructions and domain procedures as Skills. Install community skills or author your own.',
  },
  {
    icon: Workflow,
    title: 'Workflows',
    body: 'Chain AI prompts, tools, and conditions in a visual workflow editor and trigger them from a single hotkey or schedule.',
  },
]

export function OpenPlatform() {
  const { t, locale } = useI18n()

  return (
    <section
      id="platform"
      aria-label={t('MCP servers, plugins, skills, and workflows')}
      className={styles.section}
    >
      <Container className={styles.sectionContainer}>
        <div
          className={`${styles.sectionHeading} ${styles.sectionHeadingSplit}`}
          data-reveal
        >
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-content-ash">
            {t('Extensible AI platform')}
          </p>
          <h2 className="font-display mt-3 text-3xl tracking-tight text-content sm:text-4xl">
            {t(
              'Extend your AI agent with MCP servers, plugins, skills, and workflows'
            )}
          </h2>
          <p className="mt-4 text-lg text-content-muted">
            {t(
              'Connect external tools, install open-source plugins, teach repeatable skills, and automate multi-step workflows from one keyboard shortcut.'
            )}
          </p>
        </div>

        <div
          className={`${styles.cards} mt-12 grid grid-cols-1 md:grid-cols-2`}
        >
          {PILLARS.map((pillar, index) => (
            <div
              key={pillar.title}
              className={`${styles.card} ${styles.platformCard}`}
              data-spotlight
              data-reveal
            >
              <PlatformVisual index={index} />
              <div className={styles.platformCopy}>
                <pillar.icon className={styles.cardIcon} aria-hidden="true" />
                <h3 className="font-display text-lg font-semibold text-content">
                  {t(pillar.title)}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-content-muted">
                  {t(pillar.body)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Container>
    </section>
  )
}

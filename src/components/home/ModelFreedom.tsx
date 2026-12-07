import { useI18n } from '@/i18n/I18nProvider'
import Image from 'next/image'
import type { StaticImageData } from 'next/image'
import { Cpu, Waves } from 'lucide-react'
import styles from '@/styles/Home.module.css'
import { KeyRound, Laptop, Layers } from 'lucide-react'
import { Container } from '@/components/Container'

import provider0 from '@/images/llm/openai.png'
import provider1 from '@/images/llm/anthropic.png'
import provider2 from '@/images/llm/google.jpg'
import provider3 from '@/images/llm/x.png'
import provider4 from '@/images/llm/deepseek.png'
import provider5 from '@/images/llm/moonshot.png'
import provider6 from '@/images/llm/mistral.jpg'
import provider7 from '@/images/llm/openrouter.png'
import provider8 from '@/images/llm/azure.png'
import provider9 from '@/images/llm/groq.png'
import provider10 from '@/images/llm/together.png'
import provider11 from '@/images/llm/fireworks.jpg'
import provider12 from '@/images/llm/ollama.png'
import provider13 from '@/images/llm/lm_studio.png'

const PROVIDER_LOGOS: Record<string, StaticImageData> = {
  OpenAI: provider0,
  Anthropic: provider1,
  'Google Gemini': provider2,
  'xAI Grok': provider3,
  DeepSeek: provider4,
  Moonshot: provider5,
  Mistral: provider6,
  OpenRouter: provider7,
  'Azure OpenAI': provider8,
  Groq: provider9,
  'Together AI': provider10,
  Fireworks: provider11,
  Ollama: provider12,
  'LM Studio': provider13,
}

const PROVIDERS = [
  'OpenAI',
  'Anthropic',
  'Google Gemini',
  'xAI Grok',
  'DeepSeek',
  'MiniMax',
  'Moonshot',
  'Mistral',
  'OpenRouter',
  'Azure OpenAI',
  'Groq',
  'Together AI',
  'Fireworks',
  'Ollama',
  'LM Studio',
  'MLX (on-device)',
]

const CATEGORIES = [
  'Language models',
  'Image',
  'Video',
  'Speech',
  'Transcription',
]

const CLAIMS = [
  {
    icon: KeyRound,
    title: 'Bring your own API keys for free',
    body: 'Connect your own API keys from OpenAI, Anthropic, Google, OpenRouter, and more. Enconvo never meters or caps own-key usage on any plan, including Free.',
  },
  {
    icon: Layers,
    title: 'Use existing AI subscriptions',
    body: 'Sign in with your ChatGPT, Claude, or Grok subscription to run those models directly inside Enconvo without paying twice.',
  },
  {
    icon: Laptop,
    title: 'Switch between Cloud and offline local AI',
    body: 'Use Enconvo Cloud when you want zero key setup, or run local models offline through Ollama, LM Studio, or MLX on Apple Silicon Macs.',
  },
]

export function ModelFreedom() {
  const { t, locale } = useI18n()

  return (
    <section
      id="models"
      aria-label={t('AI models and local providers')}
      className={styles.section}
    >
      <Container className={styles.sectionContainer}>
        <div className={styles.modelOverview}>
          <div
            className={`${styles.sectionHeading} ${styles.modelHeading}`}
            data-reveal
          >
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-content-ash">
              {t('Cloud AI, API keys & local models')}
            </p>
            <h2 className="font-display mt-3 text-3xl tracking-tight text-content sm:text-4xl">
              {t('Use OpenAI, Claude, Gemini, or local models in one app')}
            </h2>
            <p className="mt-4 text-lg text-content-muted">
              {t(
                'Enconvo connects language, image, video, speech, and transcription models across 20+ providers, your existing subscriptions, or local runners with no vendor lock-in.'
              )}
            </p>
          </div>

          <div data-reveal>
            <div className={styles.providers}>
              {PROVIDERS.map((name) => (
                <span
                  key={name}
                  className="rounded-md border border-hairline bg-surface-card px-3 py-1.5 text-sm text-content-body"
                >
                  <span className={styles.providerLogo} aria-hidden="true">
                    {PROVIDER_LOGOS[name] ? (
                      <Image
                        src={PROVIDER_LOGOS[name]}
                        alt=""
                        width={22}
                        height={22}
                      />
                    ) : name === 'MiniMax' ? (
                      <Waves />
                    ) : (
                      <Cpu />
                    )}
                  </span>
                  {t(name)}
                </span>
              ))}
            </div>
            <p
              className={`${styles.providerCategories} mt-4 text-center uppercase`}
            >
              {CATEGORIES.map((category) => t(category)).join('  ·  ')}
            </p>
          </div>
        </div>

        <div
          className={`${styles.cards} ${styles.modelClaims} mx-auto mt-12 grid grid-cols-1 md:grid-cols-3`}
          data-reveal
        >
          {CLAIMS.map((claim) => (
            <div
              key={claim.title}
              className={`${styles.card} p-6`}
              data-spotlight
            >
              <claim.icon className={styles.cardIcon} aria-hidden="true" />
              <h3 className="font-display text-lg font-semibold text-content">
                {t(claim.title)}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-content-muted">
                {t(claim.body)}
              </p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  )
}

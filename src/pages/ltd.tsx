import { I18nText } from '@/i18n/I18nText'
import {
  canonicalUrl,
  localizeDocsUrl,
  localizePath,
  openGraphLocales,
} from '@/i18n/locale'
import { withI18nProps } from '@/i18n/server'
import { useI18n } from '@/i18n/I18nProvider'
import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import type { GetServerSideProps } from 'next'
import type { MouseEvent } from 'react'
import { useRouter } from 'next/router'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRightIcon,
  CheckIcon,
  CounterClockwiseClockIcon,
  Cross2Icon,
  LaptopIcon,
  LightningBoltIcon,
  LockClosedIcon,
  ReaderIcon,
  ReloadIcon,
  VideoIcon,
} from '@radix-ui/react-icons'
import { HeroShowcase } from '@/components/HeroShowcase'
import { Wordmark } from '@/components/Wordmark'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { HeroLayout } from '@/components/home/HeroLayout'
import { trackEvent } from '@/lib/analytics'
import { burstConfetti } from '@/lib/ltd-confetti'
import {
  formatUsd,
  getLtdPlan,
  isLtdOfferEligible,
  LTD_OFFER,
  ltdDiscountPercent,
  ltdLoginUrl,
  ltdPlansAt,
  ltdPriceCents,
  type LtdPlan,
  type LtdPlanKey,
} from '@/data/ltdOffer'
import { usd } from '@/lib/lifetime-pricing'
import styles from '@/styles/Ltd.module.css'
import homeStyles from '@/styles/Home.module.css'

const faqs = [
  [
    'What does lifetime mean?',
    'All three plans are one-time app licenses with no recurring license fee. Standard includes one year of free updates. Premium and Teams include lifetime free updates.',
  ],
  [
    'Is AI usage included?',
    'Each plan includes a one-time Cloud points bonus. You can also connect your own AI API keys or use supported local models. AI provider charges and optional Cloud subscriptions are separate from the app license.',
  ],
  [
    'How does Teams work?',
    'This offer covers a five-seat Teams license. You become the Team admin and hold the first seat, then assign the other four by email in Enconvo under Settings → Account → Teams. Each person signs in with their own Enconvo account on one computer and keeps their own chats, memory and knowledge bases.',
  ],
  [
    'What happens after payment?',
    'Your license is linked to the Enconvo account used at checkout. Download Enconvo, sign in with that account, and start using your unlocked features.',
  ],
  [
    'Can I get a refund?',
    'Yes. Every license comes with a 30-day money-back guarantee. Request a refund in Enconvo under Settings → Account, or email support@enconvo.com.',
  ],
]

// The free-plan limits a license removes (mirrors LICENSE_COMPARISON in Pricing.tsx).
const unlocks = [
  {
    Icon: ReaderIcon,
    title: 'Unlimited knowledge bases',
    free: 'Free plan: 1',
  },
  {
    Icon: LightningBoltIcon,
    title: 'Unlimited workflows',
    free: 'Free plan: 1',
  },
  {
    Icon: VideoIcon,
    title: 'Unlimited meeting recording',
    free: 'With live captions. Free plan: 60 min/month',
  },
]

const finderOptions: { plan: LtdPlanKey; label: string; hint?: string }[] = [
  {
    plan: 'standard',
    label: '1–2 computers',
    hint: 'Want lifetime updates too? Premium includes them.',
  },
  { plan: 'premium', label: '3 computers' },
  {
    plan: 'teams',
    label: 'Team of 5',
    hint: 'Each person signs in with their own Enconvo account.',
  },
]

const perks = [
  `${LTD_OFFER.discountPercent}% off every lifetime license`,
  'Pay once, no subscription',
  '30-day money-back guarantee',
  'Up to 250,000 bonus Cloud points',
  'Lifetime updates on Premium and Teams',
  'Bring your own API keys or local models',
  'Intel and Apple Silicon',
]

// Decorative confetti pieces resting around the ticket: [left %, top %, rotation, shape].
// Placed around the ticket, never behind its edges or across the hint line.
const sprinkles = [
  [-4, 14, -24, 'bar'],
  [14, -2, 18, 'dot'],
  [80, -5, 32, 'bar'],
  [101, 24, 0, 'ring'],
  [-6, 50, 0, 'ring'],
  [102, 60, -38, 'bar'],
  [-3, 82, 46, 'bar'],
  [100, 84, 0, 'dot'],
  [48, -7, 12, 'dot'],
] as const
// KenMoo green and gold, matching the offer page palette.
const confettiColors = ['#f5c518', '#ffd648', '#f0a000', '#1f8a5b', '#f4f4f6']

type LtdPageProps = { initialAffiliateCode: string | null; now: number }

// Render the correct community branding, prices, and sharing metadata on the
// first response, before the browser's router is ready. Prices are the lifetime
// schedule's at the time of the response.
export const getServerSideProps: GetServerSideProps<LtdPageProps> =
  withI18nProps(
    async ({ query }) => ({
      props: {
        initialAffiliateCode:
          typeof query.via === 'string' ? query.via.slice(0, 200) : null,
        now: Date.now(),
      },
    }),
    '/ltd'
  )

function planPriceNote(
  plan: LtdPlan,
  affiliateCode: string | undefined,
  now: number
) {
  return plan.deviceCount > 1
    ? `one-time · ${formatUsd(
        Math.round(ltdPriceCents(plan, affiliateCode, now) / plan.deviceCount)
      )} per computer`
    : 'one-time payment'
}

// Crystal community campaign. Design variance 6, motion 5, density 4: the
// visitor claims a community ticket, finds the plan that fits their computers, and
// follows a visible path to checkout. No timers or scarcity, only real terms.
export default function LtdPage({ initialAffiliateCode, now }: LtdPageProps) {
  const { t, locale } = useI18n()

  const router = useRouter()
  const inFlight = useRef(false)
  const noticeRef = useRef<HTMLDivElement>(null)
  const [loadingPlan, setLoadingPlan] = useState<LtdPlanKey | null>(null)
  const [error, setError] = useState<{
    plan: LtdPlanKey
    message: string
  } | null>(null)
  const [claimed, setClaimed] = useState(false)
  const [fit, setFit] = useState<LtdPlanKey | null>(null)
  const selected = router.isReady ? getLtdPlan(router.query.plan, now) : undefined
  const canceled = router.isReady && router.query.canceled === 'true'
  const affiliateCode = router.isReady
    ? typeof router.query.via === 'string'
      ? router.query.via.slice(0, 200)
      : undefined
    : initialAffiliateCode || undefined
  const discounted = isLtdOfferEligible(affiliateCode, now)
  const percent = LTD_OFFER.discountPercent
  // The KenMoo discount, or for everyone else a running sale's.
  const percentOff = ltdDiscountPercent(affiliateCode, now)
  const onSale = percentOff > 0
  const plans = ltdPlansAt(now)
  const offerPrices = plans.map((plan) =>
    formatUsd(ltdPriceCents(plan, 'kenmoo', now))
  )
  const title = discounted
    ? `${percent}% Off Lifetime Licenses (KenMoo) | Enconvo`
    : 'Lifetime Licenses (Pay Once) | Enconvo'
  const description = discounted
    ? `KenMoo offer: ${percent}% off Enconvo lifetime licenses (${offerPrices[0]}, ${offerPrices[1]}, and ${offerPrices[2]}). One-time payment for Mac, Windows, and Linux with a 30-day money-back guarantee.`
    : `Buy a one-time Enconvo lifetime license for Mac, Windows, and Linux at ${usd(
        plans[0].originalCents
      )}, ${usd(plans[1].originalCents)}, and ${usd(
        plans[2].originalCents
      )}. Unlimited own-key or local AI, with a 30-day refund guarantee.`
  const pageUrl = `${canonicalUrl(LTD_OFFER.path, locale)}${
    discounted ? '?via=kenmoo' : ''
  }`
  const purchaseFaq = discounted
    ? [
        'How do I get the KenMoo discount?',
        `Choose a plan using this KenMoo community offer, sign in or create your Enconvo account, and continue to checkout. Code ${LTD_OFFER.promotionCode} is applied automatically at checkout, so there is nothing to enter.`,
      ]
    : [
        'How do I buy a lifetime license?',
        'Choose a plan, sign in or create your Enconvo account, and continue to secure checkout. Your license is a one-time payment.',
      ]
  // Returning buyers already took the ticket and picked a plan.
  const ticketClaimed = claimed || Boolean(selected)
  const fitPlan = fit ? getLtdPlan(fit, now) : undefined
  const fitOption = finderOptions.find((option) => option.plan === fit)
  const progress = selected || fitPlan ? 2 : 1
  const steps = [
    ['Discount unlocked', 'Through the KenMoo link'],
    ['Pick your plan', 'Match it to your computers'],
    ['Sign in and pay', 'Secure Stripe checkout'],
    ['Activate on your computers', 'Sign in to Enconvo'],
  ]

  // Buyers returning from sign-in or a canceled checkout land at the top of the
  // page; bring their selected plan and its continue action into view.
  useEffect(() => {
    if (selected) noticeRef.current?.scrollIntoView({ block: 'start' })
  }, [selected])

  function claimTicket(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    burstConfetti(
      { x: box.left + box.width / 2, y: box.top + box.height / 3 },
      confettiColors
    )
    setClaimed(true)
  }

  async function buy(plan: LtdPlan) {
    if (inFlight.current) return
    inFlight.current = true
    setLoadingPlan(plan.key)
    setError(null)
    try {
      const { supabase } = await import('@/lib/supabase')
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession()
      if (sessionError)
        throw new Error('Could not check your sign-in. Please try again.')
      trackEvent('begin_checkout', {
        plan: plan.key,
        signed_in: Boolean(session),
      })
      if (!session) {
        await router.push(ltdLoginUrl(plan, affiliateCode))
        return
      }

      const response = await fetch('/api/subscription/ltd_checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          lookupKey: plan.key,
          via: affiliateCode,
          locale,
        }),
      })
      if (response.status === 401) {
        try {
          await supabase.auth.signOut?.({ scope: 'local' })
        } catch {}
        await router.push(ltdLoginUrl(plan, affiliateCode))
        return
      }
      const result = await response.json()
      if (!response.ok)
        throw new Error(
          result.error ||
            'Checkout is temporarily unavailable. Please try again.'
        )
      const destination = new URL(result.url)
      if (
        destination.protocol !== 'https:' ||
        destination.hostname !== 'checkout.stripe.com'
      ) {
        throw new Error('Could not open checkout. Please try again.')
      }
      window.location.assign(destination.href)
    } catch (cause) {
      setError({
        plan: plan.key,
        message:
          cause instanceof Error
            ? cause.message
            : 'Could not open checkout. Please try again.',
      })
    } finally {
      inFlight.current = false
      setLoadingPlan(null)
    }
  }

  return (
    <div
      className={`${styles.page} ${
        discounted ? styles.offerMode : ''
      } bg-canvas text-content`}
    >
      <HeroLayout />
      <Head>
        <title>{t(title)}</title>
        <meta name="description" content={t(description)} />
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href={pageUrl} key="canonical" />
        <meta property="og:locale" content={openGraphLocales[locale]} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Enconvo" />
        <meta property="og:title" content={t(title)} />
        <meta property="og:description" content={t(description)} />
        <meta property="og:url" content={pageUrl} />
        <meta
          property="og:image"
          content="https://www.enconvo.com/og/enconvo-speak-select-ask-v3.jpg"
        />
        <meta
          property="og:image:alt"
          content={t(
            'Enconvo native AI assistant and agent for Mac, Windows, and Linux'
          )}
        />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={t(title)} />
        <meta name="twitter:description" content={t(description)} />
        <meta
          name="twitter:image"
          content="https://www.enconvo.com/og/enconvo-speak-select-ask-v3.jpg"
        />
      </Head>

      <a className={styles.skipLink} href="#plans">
        {t('Skip to offers')}
      </a>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label={t('Enconvo home')}>
          <Image src="/logo.webp" alt="" width={32} height={32} priority />
          <Wordmark />
        </Link>
        <nav aria-label={t('Offer navigation')}>
          <a href="#unlocks">{t('What you get')}</a>
          <a href="#faq">{t('FAQ')}</a>
          <Link href="/account" prefetch={false}>
            {t('My account')}
          </Link>
          <LanguageSwitcher />
        </nav>
      </header>

      <main id="offer" className={styles.main}>
        <section aria-labelledby="offer-title">
          <div
            className={`${styles.hero} ${discounted ? styles.heroOffer : ''}`}
          >
            <div className={styles.heroCopy}>
              {discounted && (
                <a
                  className={styles.community}
                  href={localizePath(LTD_OFFER.communityUrl, locale)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('Visit the KenMoo Facebook community')}
                >
                  <span className={styles.logoTile} data-logo="enconvo">
                    <Image
                      src="/logo.webp"
                      alt={t('Enconvo')}
                      width={66}
                      height={66}
                      priority
                    />
                  </span>
                  <Cross2Icon aria-hidden="true" />
                  <span className={styles.logoTile}>
                    <Image
                      src={LTD_OFFER.communityIcon}
                      alt={t('KenMoo LTD community')}
                      width={56}
                      height={56}
                      priority
                    />
                  </span>
                </a>
              )}
              <p className={styles.offerLabel}>
                {discounted
                  ? t('KenMoo community lifetime deal')
                  : t('Enconvo lifetime licenses')}
              </p>
              <h1 id="offer-title">
                {/* The homepage's headline; plain text here, so the offer line stays the only gold. */}
                <I18nText
                  source="The {assistant} built for your desktop."
                  values={{ assistant: t('AI assistant') }}
                />
                <br />
                <span>
                  {discounted
                    ? t('{p0}% off. Pay once.', { p0: percent })
                    : t('Pay once.')}
                </span>
              </h1>
              <p className={styles.subtitle}>
                {t(
                  'Pay once to unlock unlimited knowledge bases, workflows, and meeting recording on Mac, Windows, and Linux, with unlimited own-key or local AI.'
                )}
              </p>
              {discounted && (
                <div className={styles.heroActions}>
                  <a href="#plans" className={styles.offerButton}>
                    {t('Choose your plan')}
                    <ArrowRightIcon aria-hidden="true" />
                  </a>
                  <p>
                    {t('From ')}
                    <s>
                      <span className="sr-only">{t('Original price ')}</span>
                      {formatUsd(plans[0].originalCents)}
                    </s>{' '}
                    <strong>
                      {formatUsd(ltdPriceCents(plans[0], affiliateCode, now))}
                    </strong>
                    <span>
                      <CounterClockwiseClockIcon aria-hidden="true" />
                      {t('One-time payment · 30-day money-back guarantee')}
                    </span>
                  </p>
                </div>
              )}
            </div>
            {discounted && (
              <div className={styles.ticketStage}>
                {sprinkles.map(([left, top, rotate, shape]) => (
                  <i
                    key={`${left}-${top}`}
                    aria-hidden="true"
                    className={styles.sprinkle}
                    data-shape={shape}
                    style={{
                      left: `${left}%`,
                      top: `${top}%`,
                      rotate: `${rotate}deg`,
                    }}
                  />
                ))}
                <button
                  type="button"
                  data-ticket="kenmoo"
                  className={styles.ticket}
                  data-claimed={ticketClaimed || undefined}
                  aria-pressed={ticketClaimed}
                  onClick={claimTicket}
                >
                  <span className={styles.ticketMain}>
                    <span className={styles.ticketEyebrow}>
                      {t('KenMoo community ticket')}
                    </span>
                    <span className={styles.ticketValue}>
                      <strong>{percent}</strong>
                      <span>
                        <span>%</span>
                        <span>{t('OFF')}</span>
                      </span>
                    </span>
                    <span className={styles.ticketTerms}>
                      {t('Standard, Premium, and Teams licenses')}
                    </span>
                    {ticketClaimed && (
                      <span className={styles.stamp} aria-hidden="true">
                        {t('Claimed')}
                      </span>
                    )}
                  </span>
                  <span className={styles.ticketStub}>
                    {ticketClaimed ? (
                      <>
                        <CheckIcon aria-hidden="true" />
                        {t('Applied automatically at checkout')}
                      </>
                    ) : (
                      t('Tap to claim your ticket')
                    )}
                  </span>
                </button>
                <p className={styles.ticketHint} role="status">
                  {ticketClaimed ? (
                    <>
                      {t('Ticket claimed. ')}
                      <a href="#plans">
                        {t('Pick your plan')}
                        <ArrowRightIcon aria-hidden="true" />
                      </a>
                    </>
                  ) : (
                    t('Code {p0} applies automatically at checkout.', {
                      p0: LTD_OFFER.promotionCode,
                    })
                  )}
                </p>
              </div>
            )}
          </div>

          {discounted && (
            <>
              <div className={styles.marquee}>
                <div className={styles.marqueeTrack}>
                  <ul aria-label={t('Deal highlights')}>
                    {perks.map((perk) => (
                      <li key={perk}>{t(perk)}</li>
                    ))}
                  </ul>
                  <ul aria-hidden="true">
                    {perks.map((perk) => (
                      <li key={perk}>{t(perk)}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <ol
                className={styles.steps}
                aria-label={t('Your path to a lifetime license')}
              >
                {steps.map(([name, detail], index) => (
                  <li
                    key={name}
                    data-state={
                      index < progress
                        ? 'done'
                        : index === progress
                        ? 'current'
                        : undefined
                    }
                    aria-current={index === progress ? 'step' : undefined}
                  >
                    <span className={styles.stepMark} aria-hidden="true">
                      {index < progress ? <CheckIcon /> : index + 1}
                    </span>
                    <span>
                      <strong>
                        {index < progress && (
                          <span className="sr-only">{t('Done: ')}</span>
                        )}
                        {t(name)}
                      </strong>
                      <small>{t(detail)}</small>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}

          {selected ? (
            <div ref={noticeRef} className={styles.notice}>
              <p role="status">
                {canceled && t('Checkout canceled. ')}
                {onSale ? (
                  <I18nText
                    source="Your {plan} plan is selected at {price} with your {percent}% discount."
                    values={{
                      plan: t(selected.name),
                      price: (
                        <strong>
                          {formatUsd(ltdPriceCents(selected, affiliateCode, now))}
                        </strong>
                      ),
                      percent: percentOff,
                    }}
                  />
                ) : (
                  t('Your {plan} plan is selected.', { plan: t(selected.name) })
                )}
              </p>
              <button
                type="button"
                data-checkout={selected.key}
                onClick={() => buy(selected)}
                disabled={loadingPlan !== null}
                aria-busy={loadingPlan === selected.key}
                className={styles.noticeButton}
              >
                {loadingPlan === selected.key ? (
                  <>
                    <ReloadIcon className={styles.spinner} />
                    {t('Opening checkout')}
                  </>
                ) : (
                  <>
                    {canceled
                      ? t('Return to checkout')
                      : t('Continue to checkout')}
                    <ArrowRightIcon aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          ) : canceled ? (
            <p className={styles.notice} role="status">
              {t('Checkout canceled. Choose a plan whenever you’re ready.')}
            </p>
          ) : null}

          <div id="plans" className={styles.finder}>
            <h2 id="finder-title">
              {t('How many computers will you use Enconvo on?')}
            </h2>
            <div
              role="radiogroup"
              aria-labelledby="finder-title"
              className={styles.finderOptions}
            >
              {finderOptions.map((option) => (
                <label
                  key={option.plan}
                  data-checked={fit === option.plan || undefined}
                >
                  <input
                    type="radio"
                    name="ltd-macs"
                    value={option.plan}
                    checked={fit === option.plan}
                    onChange={() => setFit(option.plan)}
                  />
                  <LaptopIcon aria-hidden="true" />
                  {t(option.label)}
                </label>
              ))}
            </div>
            <p className={styles.finderResult} aria-live="polite">
              {fitPlan ? (
                <>
                  <I18nText
                    source="{plan} fits you: {price} once{perMac}."
                    values={{
                      plan: <strong>{t(fitPlan.name)}</strong>,
                      price: formatUsd(ltdPriceCents(fitPlan, affiliateCode, now)),
                      perMac:
                        fitPlan.deviceCount > 1
                          ? t(' ({price} per computer)', {
                              price: formatUsd(
                                Math.round(
                                  ltdPriceCents(fitPlan, affiliateCode, now) /
                                    fitPlan.deviceCount
                                )
                              ),
                            })
                          : '',
                    }}
                  />
                  {onSale ? (
                    <strong className={styles.finderSave}>
                      {t(' You save {p0}.', {
                        p0: formatUsd(
                          fitPlan.originalCents -
                            ltdPriceCents(fitPlan, affiliateCode, now)
                        ),
                      })}
                    </strong>
                  ) : (
                    ''
                  )}
                  {fitOption?.hint ? ` ${t(fitOption.hint)}` : ''}
                </>
              ) : (
                t('Pick one and we’ll highlight the plan that fits.')
              )}
            </p>
          </div>

          <div className={styles.plans}>
            {plans.map((plan) => (
              <article
                key={plan.key}
                id={`deal-${plan.key}`}
                className={`${styles.plan} ${
                  plan.key === 'premium' ? styles.premium : ''
                }`}
                aria-labelledby={`plan-${plan.key}`}
                data-selected={selected?.key === plan.key || undefined}
                data-fit={fit === plan.key || undefined}
              >
                <div className={styles.planHeading}>
                  <h2 id={`plan-${plan.key}`}>{t(plan.name)}</h2>
                  {fit === plan.key ? (
                    <span className={styles.planLabel}>{t('Your fit')}</span>
                  ) : (
                    plan.key === 'premium' && (
                      <span className={styles.planLabel}>
                        {t('Recommended')}
                      </span>
                    )
                  )}
                </div>
                <p className={styles.planDescription}>{t(plan.description)}</p>
                <div className={styles.prices}>
                  {onSale && (
                    <div className={styles.priceWas}>
                      <span className={styles.oldPrice}>
                        <span className="sr-only">{t('Original price ')}</span>
                        <s>{formatUsd(plan.originalCents)}</s>
                      </span>
                      <span className={styles.savings}>
                        {t('Save {p0}', {
                          p0: formatUsd(
                            plan.originalCents -
                              ltdPriceCents(plan, affiliateCode, now)
                          ),
                        })}
                      </span>
                    </div>
                  )}
                  <span className={styles.price}>
                    <span className="sr-only">
                      {onSale ? t('Offer price ') : t('Price ')}
                    </span>
                    {formatUsd(ltdPriceCents(plan, affiliateCode, now))}
                  </span>
                  <span className={styles.priceNote}>
                    {t(planPriceNote(plan, affiliateCode, now))}
                  </span>
                </div>
                <button
                  type="button"
                  data-checkout={plan.key}
                  onClick={() => buy(plan)}
                  disabled={!router.isReady || loadingPlan !== null}
                  aria-busy={loadingPlan === plan.key}
                  aria-describedby={
                    error?.plan === plan.key ? `error-${plan.key}` : undefined
                  }
                  className={styles.buyButton}
                >
                  {loadingPlan === plan.key ? (
                    <>
                      <ReloadIcon className={styles.spinner} />
                      {t('Opening checkout')}
                    </>
                  ) : (
                    <>
                      {t('Buy {plan}', { plan: t(plan.name) })}
                      <ArrowRightIcon />
                    </>
                  )}
                </button>
                {error?.plan === plan.key && (
                  <p
                    id={`error-${plan.key}`}
                    role="alert"
                    className={styles.error}
                  >
                    {t(error.message)}
                  </p>
                )}
                <p className={styles.planGuarantee}>
                  <CounterClockwiseClockIcon aria-hidden="true" />
                  {t('30-day money-back guarantee')}
                </p>
                <div className={styles.perforation} aria-hidden="true" />
                <ul className={styles.planFeatures}>
                  {[
                    plan.devices,
                    plan.updates,
                    plan.key === 'standard'
                      ? '50,000 Cloud points bonus'
                      : plan.key === 'premium'
                      ? '150,000 Cloud points bonus'
                      : '250,000 Cloud points bonus',
                  ].map((feature) => (
                    <li key={feature}>
                      <CheckIcon aria-hidden="true" />
                      <span>{t(feature)}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <p className={styles.purchaseNote}>
            <I18nText
              source={'{p0} Prices in USD, before applicable taxes.'}
              values={{
                p0: discounted
                  ? t(
                      'Your KenMoo {p0}% discount is applied automatically at checkout.',
                      { p0: percent }
                    )
                  : onSale
                    ? t(
                        'Your {p0}% discount is applied automatically at checkout.',
                        { p0: percentOff }
                      )
                    : t('One-time payment.'),
              }}
            />
          </p>
        </section>

        <section className={styles.guarantee} aria-labelledby="guarantee-title">
          <div className={styles.seal} aria-hidden="true">
            <strong>30</strong>
            <span>{t('day')}</span>
            <small>{t('money-back')}</small>
          </div>
          <div>
            <h2 id="guarantee-title">
              {t('Try it for 30 days. Your money back if it’s not for you.')}
            </h2>
            <p>
              <I18nText
                source={
                  'Every license comes with a 30-day money-back guarantee. Request a refund in Enconvo under Settings → Account, or email {p0}.'
                }
                values={{
                  p0: (
                    <a href="mailto:support@enconvo.com">
                      {t('support@enconvo.com')}
                    </a>
                  ),
                }}
              />
            </p>
          </div>
          <ul className={styles.assurance} aria-label={t('Purchase details')}>
            <li>
              <LockClosedIcon aria-hidden="true" />
              {t('Secure Stripe checkout')}
            </li>
            <li>
              <LaptopIcon aria-hidden="true" />
              {t('macOS 14+ · Windows 10+ · Linux')}
            </li>
          </ul>
        </section>

        <section
          id="unlocks"
          className={styles.unlocks}
          aria-labelledby="unlocks-title"
        >
          <div>
            <h2 id="unlocks-title">{t('What every license unlocks')}</h2>
            <p>
              {t(
                'SmartBar, App Sidebar, PopBar, Dynamic Island, dictation, plugins, and MCP tools are free for everyone. A license removes the limits on the rest, for good.'
              )}
            </p>
          </div>
          <ul className={styles.unlockList}>
            {unlocks.map(({ Icon, title, free }) => (
              <li key={title}>
                <Icon aria-hidden="true" />
                <span>
                  <strong>{t(title)}</strong>
                  <small>{t(free)}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section
          id="features"
          className={styles.features}
          aria-labelledby="features-title"
        >
          <p className={styles.sectionLabel}>{t('See Enconvo in action')}</p>
          <h2 id="features-title">
            {t('See what Enconvo does across your Mac')}
          </h2>
          <p className={styles.sectionIntro}>
            {t('Short demos of what Enconvo does on your Mac every day.')}
          </p>
          <div className={homeStyles.page}>
            <HeroShowcase />
          </div>
        </section>

        <section id="faq" className={styles.faq} aria-labelledby="faq-title">
          <div className={styles.faqIntro}>
            <h2 id="faq-title">{t('Lifetime license FAQ')}</h2>
            <p>
              <I18nText
                source={'Still have a question? Email {p0}.'}
                values={{
                  p0: (
                    <a href="mailto:support@enconvo.com">
                      {t('support@enconvo.com')}
                    </a>
                  ),
                }}
              />
            </p>
          </div>
          <div className={styles.faqList}>
            {[purchaseFaq, ...faqs].map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {t(question)}
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{t(answer)}</p>
              </details>
            ))}
          </div>
        </section>

        {discounted && (
          <section
            className={styles.closingOffer}
            aria-labelledby="closing-title"
          >
            <span className={styles.logoTile}>
              <Image
                src={LTD_OFFER.communityIcon}
                alt=""
                width={56}
                height={56}
              />
            </span>
            <div>
              <h2 id="closing-title">
                {t('Your {p0}% KenMoo ticket is ready.', { p0: percent })}
              </h2>
              <p>
                <I18nText
                  source={
                    'From {p0}. One payment, with a 30-day money-back guarantee.'
                  }
                  values={{
                    p0: formatUsd(ltdPriceCents(plans[0], affiliateCode, now)),
                  }}
                />
              </p>
            </div>
            <a href="#plans" className={styles.offerButton}>
              {t('Choose your plan')}
              <ArrowRightIcon aria-hidden="true" />
            </a>
          </section>
        )}
      </main>

      <footer className={styles.footer}>
        <p>
          © {new Date().getFullYear()} {t(' Enconvo')}
        </p>
        <nav aria-label={t('Footer')}>
          <Link href="/terms">{t('Terms')}</Link>
          <Link href="/privacy">{t('Privacy')}</Link>
          <a href={localizeDocsUrl('https://docs.enconvo.ai', locale)}>
            {t('Help')}
          </a>
        </nav>
      </footer>
    </div>
  )
}

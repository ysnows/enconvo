import { I18nText } from '@/i18n/I18nText'
import { useI18n } from '@/i18n/I18nProvider'
import { countKey } from '@/i18n/locale'
import auroraBloom from '@/images/hero-aurora-bloom.webp'
import styles from '@/styles/Home.module.css'
import compare from '@/styles/PlanComparison.module.css'
import cards from '@/styles/PricingCards.module.css'
import clsx from 'clsx'
import Link from 'next/link'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { AffiliateOffer, useAffiliateOffer } from '@/components/AffiliateOffer'
import {
  resolvePlanPricingOffer,
  type AffiliateOffer as AffiliateOfferData,
} from '@/lib/affiliate-offer'
import { ByVisitorOs } from '@/components/ByVisitorOs'
import { LinuxLogoIcon, WindowsLogoIcon } from '@/components/PlatformIcons'
import { SaleCountdown, saleLastDay } from '@/components/Sale'
import { startCheckout, type CheckoutPlacement } from '@/lib/plan-checkout'
import {
  lifetimePrices,
  lifetimeSale,
  saleCents,
  TEAMS_BASE_SEATS,
  teamsCents,
  usd,
} from '@/lib/lifetime-pricing'
import {
  formatCompactPoints,
  formatExactPoints,
  tightenCjkSpacing,
} from '@/lib/cloud-pricing-format'

interface CheckIconProps {
  className: string
}

function CheckIcon({ className }: CheckIconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={clsx(
        'h-6 w-6 flex-none fill-current stroke-current',
        className
      )}
    >
      <path
        d="M9.307 12.248a.75.75 0 1 0-1.114 1.004l1.114-1.004ZM11 15.25l-.557.502a.75.75 0 0 0 1.15-.043L11 15.25Zm4.844-5.041a.75.75 0 0 0-1.188-.918l1.188.918Zm-7.651 3.043 2.25 2.5 1.114-1.004-2.25-2.5-1.114 1.004Zm3.4 2.457 4.25-5.5-1.187-.918-4.25 5.5 1.188.918Z"
        strokeWidth={0}
      />
      <circle
        cx={12}
        cy={12}
        r={8.25}
        fill="none"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * A plan button's press. The button waits while checkout opens, and tells its card or column
 * through `onFailed` when it didn't (lib/plan-checkout.ts): false as a press starts, true when
 * that press came to nothing.
 */
function useStartCheckout(
  lookupKey: string,
  onFailed?: (failed: boolean) => void,
  placement?: CheckoutPlacement
) {
  const { locale } = useI18n()
  const [isLoading, setIsLoading] = useState(false)
  const start = async (extra?: Record<string, unknown>) => {
    setIsLoading(true)
    onFailed?.(false)
    const leaving = await startCheckout(lookupKey, locale, extra, placement)
    if (!leaving) onFailed?.(true)
    setIsLoading(false)
  }
  return { isLoading, start }
}

/**
 * Whether the last checkout started from a card or a column didn't open. It is about the plan
 * the button offered when it was pressed: the line goes for good once the card shows another
 * tier or billing period, and an answer that comes in after that shows nothing.
 */
function useCheckoutFailed(lookupKey: string) {
  const [failedKey, setFailedKey] = useState<string | null>(null)
  useEffect(() => setFailedKey(null), [lookupKey])
  const setFailed = (failed: boolean) => setFailedKey(failed ? lookupKey : null)
  return [failedKey === lookupKey, setFailed] as const
}

/**
 * Says that checkout didn't open, at the head of the note under the button that was pressed.
 * The button is the way to try again: it keeps the tier, the period and the seats. It sits in
 * the note because the button and the note are rows the cards and the columns share.
 */
function CheckoutFailed({ className }: { className: string }) {
  const { t } = useI18n()
  return (
    <span role="alert" className={className}>
      {t('Could not open checkout. Please try again.')}
    </span>
  )
}

interface Renewal {
  /** What each renewal charges before tax, e.g. `$96`. */
  amount: string
  period: 'month' | 'year'
}

interface PlanProps {
  name: string
  price: string
  wasPrice?: string
  priceNote?: string
  billingNote?: string
  allowance?: string
  lookupKey: string
  badge?: string
  description: string
  startText?: string
  detailsHref?: string
  features: string[]
  featured?: boolean
  /** A subscription's renewal, stated under its button. */
  renewal?: Renewal
}

// The auto-renewal terms under a Cloud plan's button: what renews, how to cancel and when
// cancelling takes effect (the billing portal cancels at the end of the paid period). In the
// comparison table, `compact` keeps each column to its amount, and the table's foot says the
// rest once. Checkout repeats them beside Stripe's Subscribe button (lib/renewal-terms.ts).
function RenewalTerms({
  amount,
  period,
  compact = false,
  className,
  before,
  after,
}: Renewal & {
  compact?: boolean
  className: string
  before?: ReactNode
  after?: ReactNode
}) {
  const { t } = useI18n()
  const values = { p0: amount }
  const text = compact
    ? period === 'year'
      ? t('Auto-renews at {p0}/year plus tax.', values)
      : t('Auto-renews at {p0}/month plus tax.', values)
    : period === 'year'
    ? t(
        'Renews automatically at {p0}/year plus tax until you cancel. Cancel anytime under Manage billing in your account; the plan stays active until the end of the paid year.',
        values
      )
    : t(
        'Renews automatically at {p0}/month plus tax until you cancel. Cancel anytime under Manage billing in your account; the plan stays active until the end of the paid month.',
        values
      )
  return (
    <p className={className}>
      {before}
      {text}
      {after}
    </p>
  )
}

// ---- Plan comparison: how the seven plans differ, and every feature with its Free
// limit. Values mirror the in-app plan picker (PlansDialog), the worker's
// cloudTiers.ts and the sync quotas.

// The two Pricing dimension groups. The names are catalog keys.
type PlanGroup = 'You bring the AI' | 'We bring the AI'
const PLAN_GROUPS: { id: PlanGroup }[] = [
  { id: 'You bring the AI' },
  { id: 'We bring the AI' },
]

type PlanColumn = {
  name: string
  group: PlanGroup
  best: string
  featured?: boolean
}

// Column order for the table; Cloud prices come from CLOUD_TIERS.
const PLAN_COLUMNS: PlanColumn[] = [
  {
    name: 'Free',
    group: 'You bring the AI',
    best: 'Core features free with your own API keys or local models.',
  },
  {
    name: 'Standard',
    group: 'You bring the AI',
    best: 'Two devices, your own API keys.',
  },
  {
    name: 'Premium',
    group: 'You bring the AI',
    best: 'Lifetime updates on up to 3 devices.',
  },
  {
    name: 'Teams',
    group: 'You bring the AI',
    // {p0} is the seat price on the lifetime schedule.
    best: 'One account per person, +{p0} a seat.',
  },
  {
    name: 'Starter',
    group: 'We bring the AI',
    best: 'Light daily use, no API keys.',
  },
  {
    name: 'Plus',
    group: 'We bring the AI',
    best: 'Daily use and Sync, no API keys.',
  },
  {
    name: 'Pro',
    group: 'We bring the AI',
    best: 'Heavy daily use and agents.',
    featured: true,
  },
  {
    name: 'Max',
    group: 'We bring the AI',
    best: 'All-day agents and long tasks.',
  },
]

type DiffCell =
  | { kind: 'included' }
  | { kind: 'none' }
  | {
      kind: 'value'
      text: string
      unit?: string
      unitValues?: Record<string, string>
      tone?: 'good' | 'limit' | 'muted'
    }
  | {
      kind: 'points'
      points: number
      notation: 'exact' | 'compact'
      unit?: string
    }
const INCLUDED: DiffCell = { kind: 'included' }
const NONE: DiffCell = { kind: 'none' }
const amount = (text: string, unit?: string): DiffCell => ({
  kind: 'value',
  text,
  unit,
})
const pointsCell = (
  points: number,
  notation: 'exact' | 'compact',
  unit?: string
): DiffCell => ({ kind: 'points', points, notation, unit })

// Each Cloud plan's model amounts a month, in US dollars at list price. They share the
// plan's points: what one model uses leaves less for the others. DeepSeek V4.1 Flash runs
// at a tenth of its price on plan points, within a 5-hour and a weekly limit (the Worker's
// deepseek_quota.ts); the four more models are Pro's and Max's own, and on Starter and Plus
// they come out of every other model's amount. Mirrors the app's PlansDialog.
const CLOUD_QUOTAS: Record<
  CloudTierName,
  { flash: number; fiveHours: number; week: number; fourMore: number; other: number }
> = {
  Starter: { flash: 50, fiveHours: 10, week: 25, fourMore: 5, other: 5 },
  Plus: { flash: 100, fiveHours: 20, week: 50, fourMore: 10, other: 10 },
  Pro: { flash: 500, fiveHours: 100, week: 250, fourMore: 100, other: 50 },
  Max: { flash: 1000, fiveHours: 200, week: 500, fourMore: 400, other: 100 },
}
const CLOUD_ORDER: CloudTierName[] = ['Starter', 'Plus', 'Pro', 'Max']
const dollars = (amount: number) => `$${amount.toLocaleString('en-US')}`
const quotaCells = (
  cell: (quotas: (typeof CLOUD_QUOTAS)[CloudTierName]) => DiffCell
): DiffCell[] => [
  NONE,
  NONE,
  NONE,
  NONE,
  ...CLOUD_ORDER.map((name) => cell(CLOUD_QUOTAS[name])),
]

// One cell per PLAN_COLUMNS entry, in its order.
const PLAN_DIFFS: { feature: string; hint?: string; cells: DiffCell[] }[] = [
  {
    feature: 'All features',
    hint: 'Free has limits, listed below',
    cells: [
      { kind: 'value', text: 'Has limits', tone: 'limit' },
      INCLUDED,
      INCLUDED,
      INCLUDED,
      INCLUDED,
      INCLUDED,
      INCLUDED,
      INCLUDED,
    ],
  },
  {
    feature: 'Cloud points',
    hint: 'For Cloud models and services',
    cells: [
      pointsCell(5_000, 'exact', 'once'),
      pointsCell(50_000, 'exact', 'bonus'),
      pointsCell(150_000, 'exact', 'bonus'),
      pointsCell(50_000, 'exact', 'per seat'),
      pointsCell(250_000, 'compact', 'a month'),
      pointsCell(500_000, 'compact', 'a month'),
      pointsCell(2_500_000, 'compact', 'a month'),
      pointsCell(5_000_000, 'compact', 'a month'),
    ],
  },
  {
    feature: 'DeepSeek V4.1 Flash',
    hint: 'A month, out of the plan points',
    cells: quotaCells((quotas) => ({
      kind: 'value',
      text: dollars(quotas.flash),
      unit: '{p0} every 5 hours, {p1} a week',
      unitValues: {
        p0: dollars(quotas.fiveHours),
        p1: dollars(quotas.week),
      },
    })),
  },
  {
    feature: 'Four more models',
    hint: 'GLM-5.3 Flash, MiniMax M3.1 Flash, MiniMax M3 and DeepSeek V4 Pro',
    cells: quotaCells((quotas) =>
      quotas.fourMore > quotas.other
        ? amount(dollars(quotas.fourMore), 'a month')
        : { kind: 'value', text: 'In every other model', tone: 'muted' }
    ),
  },
  {
    feature: 'Every other model',
    hint: 'GPT, Claude, Gemini, image, TTS and more',
    cells: quotaCells((quotas) => amount(dollars(quotas.other), 'a month')),
  },
  {
    feature: 'Devices',
    hint: 'Signed in at the same time',
    cells: [
      amount('1'),
      amount('2'),
      amount('3'),
      amount('1', 'per seat'),
      amount('3'),
      amount('5'),
      amount('5'),
      amount('5'),
    ],
  },
  {
    feature: 'Sync storage',
    hint: 'Chats, settings & knowledge across computers',
    cells: [
      NONE,
      amount('50 MB'),
      amount('100 MB'),
      amount('100 MB'),
      NONE,
      amount('100 MB'),
      amount('100 MB'),
      amount('100 MB'),
    ],
  },
  {
    feature: 'Updates',
    hint: 'New versions of Enconvo',
    cells: [
      NONE,
      amount('1 year'),
      amount('Lifetime'),
      amount('Lifetime'),
      INCLUDED,
      INCLUDED,
      INCLUDED,
      INCLUDED,
    ],
  },
  {
    feature: 'Priority support',
    cells: [NONE, NONE, NONE, NONE, INCLUDED, INCLUDED, INCLUDED, INCLUDED],
  },
]

// `free` is how Free gets the feature: every plan, a limit, or paid only.
type Access =
  | { kind: 'all' }
  | { kind: 'limit'; limit: string }
  | { kind: 'paid' }
const ALL: Access = { kind: 'all' }
const PAID: Access = { kind: 'paid' }
const limit = (value: string): Access => ({ kind: 'limit', limit: value })

// `span` is the card's width out of twelve and `columns` how its items are laid out: two
// cards in a row hold the same number of item rows, so neither has empty space.
const FEATURE_GROUPS: {
  title: string
  subtitle: string
  icon: string
  span: number
  columns: number
  items: { name: string; description: string; access: Access }[]
}[] = [
  {
    title: 'AI & Agents',
    subtitle: 'Any model, one assistant',
    icon: 'M4 5h16v11H9l-5 4zM9 10h.01M12 10h.01M15 10h.01',
    span: 7,
    columns: 2,
    items: [
      {
        name: 'Chat with any model',
        description:
          '20+ providers — OpenAI, Claude, Gemini, DeepSeek — unlimited with your own key.',
        access: ALL,
      },
      {
        name: 'Local models',
        description: 'Ollama, LM Studio and MLX, fully offline.',
        access: ALL,
      },
      {
        name: 'Agent mode',
        description:
          'Plans, uses tools and skills, and finishes multi-step tasks.',
        access: ALL,
      },
      {
        name: 'MCP, plugins & skills',
        description: '100+ built-in tools, MCP servers and your own skills.',
        access: ALL,
      },
    ],
  },
  {
    title: 'Computer & Browser Use',
    subtitle: 'Agents that do the clicking',
    icon: 'M5 3l13 7-5.5 1.8L10.5 18zM13 13l5 5',
    span: 5,
    columns: 1,
    items: [
      {
        name: 'Computer Use',
        description: 'Agents operate your apps — click, type, read the screen.',
        access: ALL,
      },
      {
        name: 'Browser Use',
        description:
          'Agents navigate, fill in forms and download in your browser.',
        access: ALL,
      },
    ],
  },
  {
    title: 'Everywhere on your desktop',
    subtitle: 'One shortcut away',
    icon: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
    span: 6,
    columns: 1,
    items: [
      {
        name: 'SmartBar, PopBar & App Sidebar',
        description:
          'Ask about any selection or app without switching windows.',
        access: ALL,
      },
      {
        name: 'Dynamic Island',
        description: 'Live status and quick replies at the top of your screen.',
        access: ALL,
      },
      {
        name: 'Screenshot, OCR & Screen Doodle',
        description: 'Capture, read text from and mark up anything on screen.',
        access: ALL,
      },
    ],
  },
  {
    title: 'Automation',
    subtitle: 'Work that runs on its own',
    icon: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
    span: 6,
    columns: 1,
    items: [
      {
        name: 'Workflows',
        description: 'Chain steps and tools on a visual canvas.',
        access: limit('1'),
      },
      {
        name: 'Scheduled tasks',
        description: 'Run agents and workflows on a schedule.',
        access: limit('1 active'),
      },
      {
        name: 'IM bots',
        description: 'Your assistant in Telegram and Discord.',
        access: limit('1 running'),
      },
    ],
  },
  {
    title: 'Voice & Meetings',
    subtitle: 'Talk instead of type',
    icon: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
    span: 12,
    columns: 5,
    items: [
      {
        name: 'Dictation & voice commands',
        description: 'Speak into any app, or tell Enconvo what to do.',
        access: ALL,
      },
      {
        name: 'Read aloud',
        description: 'Natural voices for any text.',
        access: ALL,
      },
      {
        name: 'Meeting recording',
        description: 'Record, transcribe and summarize meetings.',
        access: limit('60 min / month'),
      },
      {
        name: 'Live captions',
        description: 'Real-time captions and translation for any audio.',
        access: limit('60 min / month'),
      },
      {
        name: 'Live Talk',
        description: 'Real-time voice conversations with AI.',
        access: limit('5 min / month'),
      },
    ],
  },
  {
    title: 'Knowledge & Memory',
    subtitle: 'Answers from your own files',
    icon: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
    span: 5,
    columns: 1,
    items: [
      {
        name: 'Knowledge bases',
        description: 'Chat with your documents, notes and folders.',
        access: limit('1'),
      },
      {
        name: 'Memory',
        description: 'Enconvo remembers your preferences and context.',
        access: ALL,
      },
    ],
  },
  {
    title: 'Phone & Sync',
    subtitle: 'Your computer, wherever you are',
    icon: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
    span: 7,
    columns: 2,
    items: [
      {
        name: 'iPhone & Android app',
        description: 'Chat with your computer’s assistant on the go.',
        access: ALL,
      },
      {
        name: 'Remote',
        description: 'Use your computer from your phone.',
        access: ALL,
      },
      {
        name: 'Avatar',
        description: 'A live character for voice chats on your phone.',
        access: ALL,
      },
      {
        name: 'Sync across computers',
        description:
          'Chats, settings and knowledge bases stay the same on every computer.',
        access: PAID,
      },
    ],
  },
]

// A feature without a tag comes with every plan, Free included.
function AccessTag({ access }: { access: Access }) {
  const { t } = useI18n()
  if (access.kind === 'all') return null
  if (access.kind === 'paid')
    return (
      <span className={clsx(compare.tag, compare.tagPaid)}>
        {t('Paid plans')}
      </span>
    )
  return (
    <span className={compare.tag}>
      {t('Free: {p0}', { p0: t(access.limit) })}
    </span>
  )
}

/** A plan column's last two rows: its button, and the note under it. */
function PlanCheckout({
  lookupKey,
  label,
  planName,
  featured,
  renewal,
}: {
  lookupKey: string
  label: string
  planName: string
  featured?: boolean
  /** A Cloud plan's renewal; without it the note is a one-time purchase's, or Free's. */
  renewal?: Renewal
}) {
  const { t } = useI18n()
  const [failed, setFailed] = useCheckoutFailed(lookupKey)
  const { isLoading, start } = useStartCheckout(
    lookupKey,
    setFailed,
    'comparison'
  )
  const failure = failed && <CheckoutFailed className={compare.planFail} />
  return (
    <>
      <button
        type="button"
        className={clsx(compare.planCta, featured && compare.planCtaFeatured)}
        disabled={isLoading}
        aria-label={t('{p0} — {p1}', { p0: t(label), p1: t(planName) })}
        onClick={() => start()}
      >
        {isLoading ? <span className={cards.spinner} /> : t(label)}
      </button>
      {renewal ? (
        <RenewalTerms
          compact
          {...renewal}
          className={compare.planNote}
          before={failure}
        />
      ) : (
        <p className={compare.planNote}>
          {failure}
          {t(
            planName === 'Free'
              ? 'No card needed'
              : 'One-time payment. Never renews.'
          )}
        </p>
      )}
    </>
  )
}

function BillingSwitch({
  billing,
  onBilling,
}: {
  billing: 'monthly' | 'annual'
  onBilling: (billing: 'monthly' | 'annual') => void
}) {
  const { t } = useI18n()
  const isAnnual = billing === 'annual'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isAnnual}
      aria-label={t('Annual billing, save 20%')}
      className={cards.switch}
      onClick={() => onBilling(isAnnual ? 'monthly' : 'annual')}
    >
      {t('Annual')} <b>−20%</b>
      <span className={cards.track} />
    </button>
  )
}

function DiffValue({ cell }: { cell: DiffCell }) {
  const { t, locale } = useI18n()
  if (cell.kind === 'none')
    return (
      <span className={compare.none} role="img" aria-label={t('Not included')}>
        —
      </span>
    )
  if (cell.kind === 'included')
    return (
      <svg
        className={compare.check}
        role="img"
        aria-label={t('Included')}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5.5 12.5 10 17l8.5-10" />
      </svg>
    )
  if (cell.kind === 'points')
    return (
      <>
        <span className={compare.value}>
          {cell.notation === 'compact'
            ? formatCompactPoints(cell.points, locale)
            : formatExactPoints(cell.points, locale)}
        </span>
        {cell.unit && <span className={compare.valueUnit}>{t(cell.unit)}</span>}
      </>
    )
  return (
    <>
      <span className={compare.value} data-tone={cell.tone}>
        {t(cell.text)}
      </span>
      {cell.unit && (
        <span className={compare.valueUnit}>
          {t(cell.unit, cell.unitValues)}
        </span>
      )}
    </>
  )
}

/**
 * A plan's price at `now` using the exact same shared quote (`resolvePlanPricingOffer`) as the
 * plan cards, comparing any active sale, linked promo code, and automatic Friend discount
 * (Codex R3 #11).
 */
export function planPrice(
  plan: PlanColumn,
  isAnnual: boolean,
  now: number,
  offer: AffiliateOfferData | null
): { price: string; was?: string } {
  if (plan.name === 'Free') return { price: '$0' }
  const sale = lifetimeSale(now)
  const salePercentOff = sale?.percentOff ?? 0
  const tier = CLOUD_TIERS.find((item) => item.name === plan.name)
  if (tier) {
    // Max has no yearly price: the annual view shows its monthly one.
    const annual = isAnnual ? tier.annual : undefined
    const list = annual ? annual.perMonth : tier.monthly.price
    const chargeCents = dollarCents(annual ? annual.price : tier.monthly.price)
    const quoted = resolvePlanPricingOffer(offer, {
      label: tier.name,
      isCloud: true,
      lookupKey: annual ? annual.lookupKey : tier.monthly.lookupKey,
      lines: [{ unitCents: chargeCents, quantity: 1 }],
      salePercentOff,
    })
    if (!quoted) return { price: list }
    return {
      price: usd(annual ? Math.round(quoted.finalCents / 12) : quoted.finalCents),
      was: list,
    }
  }
  const prices = lifetimePrices(now)
  const label = plan.name as LicenseTier
  const listCents =
    label === 'Teams'
      ? teamsCents(TEAMS_BASE_SEATS, now)
      : label === 'Premium'
      ? prices.premium.cents
      : prices.standard.cents
  const quoted = resolvePlanPricingOffer(offer, {
    label,
    isCloud: false,
    lookupKey: label.toLowerCase(),
    lines: [{ unitCents: listCents, quantity: 1 }],
    salePercentOff,
  })
  const payCents = quoted ? quoted.finalCents : saleCents(listCents, now)
  return payCents === listCents
    ? { price: usd(listCents) }
    : { price: usd(payCents), was: usd(listCents) }
}

function planUnit(plan: PlanColumn, isAnnual: boolean) {
  if (plan.name === 'Free') return 'forever'
  if (plan.name === 'Teams') return 'one-time · 5 seats'
  if (plan.group === 'You bring the AI') return 'one-time'
  if (!isAnnual) return '/month'
  return CLOUD_TIERS.find((tier) => tier.name === plan.name)?.annual
    ? '/mo · billed yearly'
    : '/month · monthly only'
}

function PlanComparison({
  billing,
  onBilling,
  now,
  offer,
  onChooseTeams,
}: {
  billing: 'monthly' | 'annual'
  onBilling: (billing: 'monthly' | 'annual') => void
  now: number
  offer: AffiliateOfferData | null
  onChooseTeams: () => void
}) {
  const { t } = useI18n()
  const [group, setGroup] = useState<PlanGroup>('You bring the AI')
  const isAnnual = billing === 'annual'
  const prices = lifetimePrices(now)
  const sale = lifetimeSale(now)
  const shown = PLAN_COLUMNS.filter((plan) => plan.group === group).length

  return (
    <div id="compare" className={compare.root}>
      <section className={compare.block} aria-labelledby="compare-plans">
        <div className={compare.heading}>
          <div>
            <h3 id="compare-plans">
              {t('Compare Enconvo plans')}
              {sale && (
                <span className={compare.saleBadge}>
                  {t(sale.badge, { p0: sale.percentOff })}
                </span>
              )}
            </h3>
            <p>
              {t(
                'Every paid plan unlocks the same desktop features. Plans differ by device count, update length, and whether you bring your own AI or use Enconvo Cloud points.'
              )}
            </p>
          </div>
        </div>

        <div
          className={compare.surface}
          style={{ '--shown': shown } as CSSProperties}
        >
          <span className={compare.split} aria-hidden="true" />
          <span className={compare.glow} aria-hidden="true" />

          {/* Too narrow for all eight: one group at a time. */}
          <div className={compare.groupBar}>
            <TierSwitch<PlanGroup>
              label="Plans to compare"
              tabs={PLAN_GROUPS}
              value={group}
              onChange={setGroup}
            />
            {group === 'We bring the AI' && (
              <BillingSwitch billing={billing} onBilling={onBilling} />
            )}
          </div>

          <div role="table" aria-label={t('Compare Enconvo plans')}>
            <div className={compare.band} role="row">
              <span role="cell" />
              <div role="columnheader" aria-colspan={4}>
                <CardKind />
              </div>
              <div role="columnheader" aria-colspan={4}>
                <CardKind cloud />
                <BillingSwitch billing={billing} onBilling={onBilling} />
              </div>
            </div>

            <div className={compare.plans} role="row">
              <div className={compare.corner} role="cell">
                <PlusIcon className={compare.cornerIcon} />
                <p>
                  <strong>{t('The two stack')}</strong>
                  {t('Add a Cloud plan to any license, any time.')}
                </p>
              </div>
              {PLAN_COLUMNS.map((plan) => {
                const tier = CLOUD_TIERS.find((c) => c.name === plan.name)
                const annual = isAnnual ? tier?.annual : undefined
                const { price, was } = planPrice(plan, isAnnual, now, offer)
                return (
                  <div
                    key={plan.name}
                    role="columnheader"
                    className={clsx(
                      compare.plan,
                      plan.group !== group && compare.off
                    )}
                  >
                    <p className={compare.planName}>
                      {t(plan.name)}
                      {plan.featured && <i>{t('Popular')}</i>}
                    </p>
                    <p className={compare.planBest}>
                      {t(plan.best, { p0: usd(prices.teams_seat.cents) })}
                    </p>
                    <p
                      className={clsx(
                        compare.planPrice,
                        price.includes('.') && compare.planPriceCents
                      )}
                    >
                      {price}
                    </p>
                    <p className={compare.planUnit}>
                      {was && (
                        <>
                          <s className={compare.planWas}>
                            <span className="sr-only">
                              {t('Original price ')}
                            </span>
                            {was}
                          </s>{' '}
                        </>
                      )}
                      {t(planUnit(plan, isAnnual))}
                    </p>
                    {plan.name === 'Teams' ? (
                      <>
                        <a
                          href="#pricing-teams"
                          className={compare.planCta}
                          onClick={onChooseTeams}
                        >
                          {t('Choose seats')}
                        </a>
                        <p className={compare.planNote}>
                          {t('One-time payment. Never renews.')}
                        </p>
                      </>
                    ) : (
                      <PlanCheckout
                        lookupKey={
                          tier
                            ? annual
                              ? annual.lookupKey
                              : tier.monthly.lookupKey
                            : plan.name.toLowerCase()
                        }
                        label={
                          tier
                            ? 'Subscribe'
                            : plan.name === 'Free'
                            ? 'Download'
                            : 'Buy License'
                        }
                        planName={plan.name}
                        featured={plan.featured}
                        renewal={
                          tier && {
                            amount: annual ? annual.price : tier.monthly.price,
                            period: annual ? 'year' : 'month',
                          }
                        }
                      />
                    )}
                  </div>
                )
              })}
            </div>

            {PLAN_DIFFS.map((row) => (
              <div
                key={row.feature}
                role="row"
                className={clsx(
                  compare.row,
                  // A row of dashes says nothing once only one group shows.
                  row.cells.every(
                    (cell, i) =>
                      cell.kind === 'none' || PLAN_COLUMNS[i].group !== group
                  ) && compare.rowQuiet
                )}
              >
                <div className={compare.rowLabel} role="rowheader">
                  <span>{t(row.feature)}</span>
                  {row.hint && <span>{t(row.hint)}</span>}
                </div>
                {row.cells.map((cell, i) => (
                  <div
                    key={PLAN_COLUMNS[i].name}
                    role="cell"
                    className={clsx(
                      compare.cell,
                      PLAN_COLUMNS[i].group !== group && compare.off
                    )}
                  >
                    <DiffValue cell={cell} />
                  </div>
                ))}
              </div>
            ))}
          </div>

          <p className={compare.foot}>
            {t(
              isAnnual
                ? // Max sells monthly only, so the annual view's Max column renews each month.
                  'Cloud plans renew automatically. Cancel anytime in Manage billing; the plan runs to the end of the period you paid for.'
                : 'Cloud plans renew automatically. Cancel anytime in Manage billing; the plan runs to the end of the paid month.'
            )}
          </p>
          {/* The phone table is for reading; buying and its terms stay on the cards. */}
          <a className={compare.back} href="#pricing">
            {t('Choose a plan')} <span aria-hidden="true">↑</span>
          </a>
        </div>
      </section>

      <section className={compare.block} aria-labelledby="compare-features">
        <div className={compare.heading}>
          <div>
            <h3 id="compare-features">{t('Features included in every Enconvo plan')}</h3>
            <p>
              {t(
                'Core desktop features, local models, and own-key AI are included on Free. Marked features have Free-tier caps or require a paid plan.'
              )}
            </p>
          </div>
          <ul className={compare.legend}>
            <li>
              <span className={compare.dot} />
              {t('Free has a limit')}
            </li>
            <li>
              <span className={clsx(compare.dot, compare.dotPaid)} />
              {t('Paid plans only')}
            </li>
          </ul>
        </div>
        <div className={compare.bento}>
          {FEATURE_GROUPS.map((features) => (
            <div
              key={features.title}
              className={clsx(
                compare.featureCard,
                features.span === 12 && compare.featureCardFull
              )}
              style={{ gridColumn: `span ${features.span}` }}
            >
              <div className={compare.featureHead}>
                <span className={compare.featureIcon}>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={features.icon} />
                  </svg>
                </span>
                <div>
                  <h4>{t(features.title)}</h4>
                  <p>{t(features.subtitle)}</p>
                </div>
              </div>
              <ul
                className={compare.featureItems}
                style={{ '--columns': features.columns } as CSSProperties}
              >
                {features.items.map((item) => (
                  <li key={item.name} className={compare.featureItem}>
                    <span>{t(item.name)}</span>
                    <AccessTag access={item.access} />
                    <p>{t(item.description)}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

// ---- The cards: Free, the Lifetime License and the Cloud Plan. Each product's
// tiers fold into its own card, and the plan table below shows them side by side.

// Hosting conferences and using other computers ship in 2.5.12, still in beta. The site
// describes what the released app does, so turn this on when 2.5.12 is released.
const SHOW_2_5_12_FEATURES = false

// Teams lifetime license (ADR 0112): the buyer becomes the Team admin and
// assigns each Seat to one person's own account, with one computer per Seat.
// The base price covers five seats; each one after that is the seat price
// (lifetime-pricing.ts).
const TEAMS_MIN_SEATS = TEAMS_BASE_SEATS
const TEAMS_MAX_SEATS = 500

type LicenseTier = 'Standard' | 'Premium' | 'Teams'
type CloudTierName = 'Starter' | 'Plus' | 'Pro' | 'Max'

const LICENSE_TABS: { id: LicenseTier }[] = [
  { id: 'Standard' },
  { id: 'Premium' },
  { id: 'Teams' },
]
const LICENSE_CTA: Record<LicenseTier, string> = {
  Standard: 'Buy Standard',
  Premium: 'Buy Premium',
  Teams: 'Buy Teams License',
}

type CardRow = {
  /** The row's message. `{p0}` in it is `strong`, set in bold. */
  text: string
  strong?: string
  /** True when `strong` is already formatted or translated for the locale. */
  rawStrong?: boolean
  desc?: string
  descValues?: Record<string, string>
  /** An "everything in…" row, marked with a plus instead of a check. */
  plus?: boolean
  rates?: boolean
}

const FREE_ROWS: CardRow[] = [
  {
    text: 'Unlimited AI with your own API key',
    desc: '20+ providers, plus local models.',
  },
  {
    text: 'Agents, Computer Use & Browser Use',
    desc: '100+ tools, MCP servers and skills.',
  },
  { text: 'SmartBar, PopBar & Dynamic Island' },
  {
    text: 'Dictation, voice commands & read aloud',
    desc:
      'On-device models are free and never counted; other cloud models use points.',
  },
  { text: 'iPhone & Android app' },
]

// What the app enforces on Free (LICENSE_DEVICES, the speech and Live Talk gates,
// each module's plan gate, the one-time welcome points, one paired computer); any paid
// plan lifts all of it, and pairs up to 10 devices per computer. The free Cloud Fast
// dictation time is the exception: every plan has some (CLOUD_FAST_TIME has the paid
// plans'). The long labels sit in the grid's wider middle column, so a new limit goes last.
const FREE_LIMITS: { label: string; value?: string; points?: number }[] = [
  { label: 'Devices', value: '1' },
  { label: 'Meetings / mo', value: '60 min' },
  { label: 'Captions / mo', value: '60 min' },
  { label: 'Live Talk / mo', value: '5 min' },
  { label: 'Knowledge base', value: '1' },
  { label: 'Workflow', value: '1' },
  { label: 'Scheduled task', value: '1 active' },
  { label: 'IM bot', value: '1 running' },
  { label: 'Points, once', points: 5_000 },
  ...(SHOW_2_5_12_FEATURES ? [{ label: 'Other computer', value: '1' }] : []),
  { label: 'Cloud Fast / day', value: '20 min' },
  { label: 'Cloud Fast / mo', value: '2 h' },
]

// Each paid plan's free Enconvo Cloud Fast dictation time, as the Worker's
// CLOUD_FAST_TIERS has it (envonvo.api.workers src/util/cloud_fast_quota.ts).
// Teams' daily and monthly allowances scale per Seat the account holds.
const CLOUD_FAST_TIME: Record<
  LicenseTier | CloudTierName,
  { day: string; month: string; perSeat?: boolean }
> = {
  Starter: {
    day: '90 min',
    month: '30 h a month. On-device models are free and never counted.',
  },
  Standard: {
    day: '90 min',
    month: '30 h a month. On-device models are free and never counted.',
  },
  Premium: {
    day: '3 h',
    month: '50 h a month. On-device models are free and never counted.',
  },
  Teams: {
    day: '3 h',
    perSeat: true,
    month:
      '50 h a month per seat. On-device models are free and never counted.',
  },
  Plus: {
    day: '3 h',
    month: '50 h a month. On-device models are free and never counted.',
  },
  Pro: {
    day: '8 h',
    month: '80 h a month. On-device models are free and never counted.',
  },
  Max: {
    day: '16 h',
    month: '160 h a month. On-device models are free and never counted.',
  },
}

function cloudFastRow(tier: LicenseTier | CloudTierName): CardRow {
  const time = CLOUD_FAST_TIME[tier]
  return {
    text: time.perSeat
      ? '{p0} free Cloud Fast dictation a day per seat'
      : '{p0} free Cloud Fast dictation a day',
    strong: time.day,
    desc: time.month,
  }
}

const PAID_ONLY: string[] = [
  'Sync',
  ...(SHOW_2_5_12_FEATURES ? ['Host conferences'] : []),
]

function licenseRows(
  tier: LicenseTier,
  seats: number,
  seatPrice: string,
  locale: string
): CardRow[] {
  const isTeams = tier === 'Teams'
  const lifetime = tier !== 'Standard'
  return [
    { text: 'Everything in Free, without the caps', plus: true },
    { text: 'Unlimited meetings, captions & Live Talk' },
    { text: 'Unlimited knowledge bases, workflows, scheduled tasks & IM bots' },
    cloudFastRow(tier),
    ...(SHOW_2_5_12_FEATURES
      ? [
          { text: 'Host conferences', desc: 'Guests join from a link.' },
          {
            text: 'Your other computers',
            desc: 'Their chats, terminal and screen, from here. Up to {p0} paired devices per computer, phones included.',
            descValues: { p0: '10' },
          },
        ]
      : []),
    {
      text: '{p0} Sync across computers',
      strong: lifetime ? '100 MB' : '50 MB',
    },
    isTeams
      ? {
          text: '{p0} Cloud points to share',
          strong: formatExactPoints(seats * 50_000, locale),
          rawStrong: true,
          desc: '{p0} per seat.',
          descValues: { p0: formatExactPoints(50_000, locale) },
        }
      : {
          text: '{p0} Cloud points bonus',
          strong: formatExactPoints(tier === 'Premium' ? 150_000 : 50_000, locale),
          rawStrong: true,
        },
    { text: '{p0} free updates', strong: lifetime ? 'Lifelong' : '1 year' },
    isTeams
      ? {
          text: '{p0} device per seat',
          strong: '1',
          desc: 'Each person signs in with their own account. More seats any time at {p0} each.',
          descValues: { p0: seatPrice },
        }
      : { text: '{p0} devices', strong: tier === 'Premium' ? '3' : '2' },
  ]
}

function cloudRows(tier: CloudTier, locale: string): CardRow[] {
  const quotas = CLOUD_QUOTAS[tier.name]
  // Pro and Max have their own amount for the four more models; Starter and Plus
  // count them in every other model.
  const fourMoreOwnRow = quotas.fourMore > quotas.other
  return [
    tier.name === 'Starter'
      ? {
          text: 'Every feature, no caps',
          desc: 'Meetings, Live Talk, knowledge bases and automations.',
          plus: true,
        }
      : {
          text: 'Everything a license unlocks',
          desc: 'Every cap off, Sync and more, while you subscribe.',
          plus: true,
        },
    {
      text: '{p0} points / month',
      strong: formatExactPoints(tier.points, locale),
      rawStrong: true,
      desc: 'The model amounts below share them.',
      rates: true,
    },
    {
      text: '{p0} of DeepSeek V4.1 Flash a month',
      strong: dollars(quotas.flash),
      rawStrong: true,
      desc: 'Up to {p0} every 5 hours and {p1} a week.',
      descValues: {
        p0: dollars(quotas.fiveHours),
        p1: dollars(quotas.week),
      },
    },
    ...(fourMoreOwnRow
      ? [
          {
            text: '{p0} of four more models a month',
            strong: dollars(quotas.fourMore),
            rawStrong: true,
            desc: 'GLM-5.3 Flash, MiniMax M3.1 Flash, MiniMax M3 and DeepSeek V4 Pro.',
          },
        ]
      : []),
    {
      text: '{p0} of every other model a month',
      strong: dollars(quotas.other),
      rawStrong: true,
      desc: fourMoreOwnRow
        ? 'GPT, Claude, Gemini, image, TTS and more.'
        : 'GPT, Claude, Gemini, GLM, MiniMax, DeepSeek V4 Pro, image and more.',
    },
    cloudFastRow(tier.name),
    { text: 'No API keys needed' },
    { text: '{p0} devices', strong: tier.name === 'Starter' ? '3' : '5' },
    { text: 'Updates + priority support' },
  ]
}

function PlusIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      className={className}
    >
      <circle cx={12} cy={12} r={8.25} />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M13 7l5 5m0 0l-5 5m5-5H6" />
    </svg>
  )
}

function AppleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  )
}

// Who supplies the AI: the two Pricing dimension groups, on top of each card.
function CardKind({ cloud = false }: { cloud?: boolean }) {
  const { t } = useI18n()
  return (
    <p className={cards.kind}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {cloud ? (
          <path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 11a3.8 3.8 0 0 1-.7 7.5z" />
        ) : (
          <>
            <circle cx={8} cy={15} r={4} />
            <path d="m11 12 8.5-8.5M16 7l3 3M13.5 9.5l2 2" />
          </>
        )}
      </svg>
      {t(cloud ? 'We bring the AI' : 'You bring the AI')}
    </p>
  )
}

function TierSwitch<Tier extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string
  tabs: { id: Tier; tag?: string }[]
  value: Tier
  onChange: (tier: Tier) => void
}) {
  const { t } = useI18n()
  const index = tabs.findIndex((tab) => tab.id === value)
  return (
    <div className={cards.seg} role="group" aria-label={t(label)}>
      <span
        className={cards.thumb}
        style={{
          width: `calc((100% - ${8 + (tabs.length - 1) * 2}px) / ${tabs.length})`,
          transform: `translateX(calc(${index} * (100% + 2px)))`,
        }}
      />
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={tab.id === value}
          onClick={() => onChange(tab.id)}
        >
          {t(tab.id)}
          {tab.tag && <i>{t(tab.tag)}</i>}
        </button>
      ))}
    </div>
  )
}

function CardButton({
  lookupKey,
  extra,
  onFailed,
  children,
}: {
  lookupKey: string
  extra?: Record<string, unknown>
  /** Free's download has nothing to fail, so its card passes none. */
  onFailed?: (failed: boolean) => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const { isLoading, start } = useStartCheckout(lookupKey, onFailed)
  return (
    <button
      type="button"
      className={cards.cta}
      disabled={isLoading}
      onClick={() => start(extra)}
    >
      {isLoading ? (
        <>
          <span className={cards.spinner} />
          {t('Going to checkout...')}
        </>
      ) : (
        children
      )}
    </button>
  )
}

/**
 * "Use another code instead", under a plan's button while a sale applies its coupon: Checkout
 * then opens without it and with the code box (Stripe takes an applied code or the box, never
 * both). It sits inside the note's line so the cards' shared rows stay aligned.
 */
function OtherCodeButton({
  lookupKey,
  extra,
  onFailed,
}: {
  lookupKey: string
  extra?: Record<string, unknown>
  onFailed: (failed: boolean) => void
}) {
  const { t } = useI18n()
  const { isLoading, start } = useStartCheckout(lookupKey, onFailed)
  return (
    <>
      {' '}
      <button
        type="button"
        className={cards.otherCode}
        disabled={isLoading}
        onClick={() => start({ ...extra, ownCode: true })}
      >
        {isLoading ? t('Going to checkout...') : t('Use another code instead')}
      </button>
    </>
  )
}

function CardRows({ rows }: { rows: CardRow[] }) {
  const { t, locale } = useI18n()
  return (
    <ul className={cards.list}>
      {rows.map((row) => (
        <li key={row.text}>
          {row.plus ? (
            <PlusIcon className={clsx(cards.ico, cards.icoPlus)} />
          ) : (
            <CheckIcon className={cards.ico} />
          )}
          <span className={clsx(cards.line, row.plus && cards.lineMuted)}>
            {row.strong ? (
              <I18nText
                source={row.text}
                values={{
                  p0: <strong>{row.rawStrong ? row.strong : t(row.strong)}</strong>,
                }}
              />
            ) : (
              t(row.text)
            )}
            {row.desc && (
              <span className={cards.desc}>
                {row.descValues
                  ? tightenCjkSpacing(t(row.desc, row.descValues), locale)
                  : t(row.desc)}
              </span>
            )}
            {row.rates && (
              <Link href="/cloud-pricing" className={cards.rates}>
                {t('See model & service rates ')}
                <span aria-hidden="true">↗</span>
              </Link>
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}

function SeatStepper({
  seats,
  onChange,
}: {
  seats: number
  onChange: (seats: number) => void
}) {
  const { t } = useI18n()
  // What's being typed: 12 passes through 1 on the way, so it's clamped when the field is left.
  const [draft, setDraft] = useState<string | null>(null)
  const clamp = (n: number) =>
    Math.min(
      TEAMS_MAX_SEATS,
      Math.max(TEAMS_MIN_SEATS, Math.floor(n) || TEAMS_MIN_SEATS)
    )

  return (
    <div className={cards.stepper}>
      <button
        type="button"
        aria-label={t('Fewer seats')}
        onClick={() => onChange(clamp(seats - 1))}
        disabled={seats <= TEAMS_MIN_SEATS}
      >
        −
      </button>
      <input
        type="number"
        min={TEAMS_MIN_SEATS}
        max={TEAMS_MAX_SEATS}
        aria-label={t('Seats')}
        value={draft ?? seats}
        onChange={(event) => {
          const value = event.target.value
          setDraft(value)
          if (Number(value) === clamp(Number(value))) onChange(Number(value))
        }}
        onBlur={() => {
          if (draft !== null) onChange(clamp(Number(draft)))
          setDraft(null)
        }}
      />
      <button
        type="button"
        aria-label={t('More seats')}
        onClick={() => onChange(clamp(seats + 1))}
        disabled={seats >= TEAMS_MAX_SEATS}
      >
        +
      </button>
    </div>
  )
}

function FreeCard() {
  const { t, locale } = useI18n()
  return (
    <article
      className={clsx(cards.card, cards.left)}
      aria-label={t('Free')}
      data-spotlight
    >
      <CardKind />
      <div className={cards.title}>
        <h3>{t('Free')}</h3>
      </div>
      <p className={cards.tagline}>{t('Core features free with your own API keys or local models.')}</p>
      <div className={cards.segSlot} />
      <div className={cards.price}>
        <span className={cards.amount}>$0</span>
        <span className={cards.unit}>{t('forever')}</span>
      </div>
      <div className={cards.sub}>
        <span>{t('No card needed')}</span>
      </div>
      {/* The visitor's own app: the Windows or Linux Beta on those systems (lib/plan-checkout). */}
      <CardButton lookupKey="free">
        <ByVisitorOs
          mac={
            <>
              <AppleIcon />
              {t('Download for Mac')}
            </>
          }
          windows={
            <>
              <WindowsLogoIcon />
              {t('Download for Windows')}
            </>
          }
          linux={
            <>
              <LinuxLogoIcon />
              {t('Download for Linux')}
            </>
          }
        />
      </CardButton>
      <p className={cards.note}>
        <ByVisitorOs
          mac={t('Requires macOS 14 or later and a free account.')}
          windows={t(
            'Requires Windows 10 or later and a free account.'
          )}
          linux={t('Requires 64-bit Linux and a free account.')}
        />
      </p>
      <div className={cards.body}>
        <CardRows rows={FREE_ROWS} />
        <div className={cards.block}>
          <p>{t('Free limits')}</p>
          <dl className={cards.spec}>
            {FREE_LIMITS.map((limit) => (
              <div key={limit.label}>
                <dt>{t(limit.label)}</dt>
                <dd>
                  {limit.points !== undefined
                    ? formatExactPoints(limit.points, locale)
                    : t(limit.value ?? '')}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className={cards.block}>
          <p>{t('Paid plans only')}</p>
          <ul className={cards.chips}>
            {PAID_ONLY.map((feature) => (
              <li key={feature}>{t(feature)}</li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  )
}

function LicenseCard({
  tier,
  onTier,
  now,
  saleBadge,
  salePercentOff = 0,
  offer,
}: {
  tier: LicenseTier
  onTier: (tier: LicenseTier) => void
  now: number
  saleBadge?: string
  salePercentOff?: number
  offer: AffiliateOfferData | null
}) {
  const { t, locale } = useI18n()
  const [seats, setSeats] = useState(TEAMS_MIN_SEATS)
  const lookupKey = tier.toLowerCase()
  const [checkoutFailed, setCheckoutFailed] = useCheckoutFailed(lookupKey)
  const prices = lifetimePrices(now)
  const isTeams = tier === 'Teams'
  const listCents = isTeams
    ? teamsCents(seats, now)
    : tier === 'Premium'
    ? prices.premium.cents
    : prices.standard.cents
  // Codex R2 #17 / Codex R3 #11: pass exact line items and quantities into the shared quote
  // helper so product-scoped promos covering `teams_seat` match Checkout while Friend discount
  // stays strictly on the eligible base line.
  const extraSeats = isTeams ? Math.max(0, seats - TEAMS_MIN_SEATS) : 0
  const planLines = isTeams
    ? [
        { unitCents: prices.teams.cents, quantity: 1 },
        ...(extraSeats > 0
          ? [{ unitCents: prices.teams_seat.cents, quantity: extraSeats, isTeamsSeat: true }]
          : []),
      ]
    : [{ unitCents: listCents, quantity: 1 }]
  const planOffer = resolvePlanPricingOffer(offer, {
    label: tier,
    isCloud: false,
    lookupKey,
    lines: planLines,
    salePercentOff: salePercentOff ?? 0,
  })
  const payCents = planOffer ? planOffer.finalCents : saleCents(listCents, now)
  const price = usd(payCents)
  const activeBadge = planOffer
    ? planOffer.source === 'sale'
      ? saleBadge
      : planOffer.source === 'friend' && planOffer.percentOff
      ? t('Friend discount −{p0}%', { p0: planOffer.percentOff })
      : planOffer.code
      ? planOffer.percentOff
        ? `${planOffer.code} −${planOffer.percentOff}%`
        : `${planOffer.code} −${usd(planOffer.amountOff ?? 0)}`
      : saleBadge
    : undefined
  const onSale = Boolean(activeBadge)
  // A struck price shares the line with the figure, so a long one steps down rather than wraps.
  const amountSize = !activeBadge
    ? undefined
    : price.length >= 8
    ? cards.amountXs
    : cards.amountSm

  return (
    <article
      id="pricing-teams"
      style={{ scrollMarginTop: 96 }}
      className={clsx(cards.card, cards.raised, onSale && cards.gold)}
      aria-label={t('Lifetime License')}
      data-spotlight
    >
      <CardKind />
      <div className={cards.title}>
        <h3>{t('Lifetime License')}</h3>
        {activeBadge && <span className={cards.badge}>{activeBadge}</span>}
      </div>
      <p className={cards.tagline}>{t('One-time license to unlock every desktop feature.')}</p>
      <div className={cards.segSlot}>
        <TierSwitch
          label="License tier"
          tabs={LICENSE_TABS}
          value={tier}
          onChange={onTier}
        />
      </div>
      <div className={cards.price} aria-live="polite" aria-atomic="true">
        {activeBadge && (
          <s className={cards.was}>
            <span className="sr-only">{t('Original price ')}</span>
            {usd(listCents)}
          </s>
        )}
        <span className={clsx(cards.amount, amountSize)}>{price}</span>
        <span className={cards.unit}>{t('one-time')}</span>
      </div>
      <div className={cards.sub}>
        {isTeams ? (
          <>
            <span>
              {t(
                countKey(locale, seats, {
                  one: '{p0} seat · {p1} / seat',
                  few: '{p0} seats · {p1} / seat (2–4)',
                  other: '{p0} seats · {p1} / seat',
                }),
                {
                  p0: seats,
                  p1: `$${(payCents / seats / 100).toFixed(2)}`,
                }
              )}
            </span>
            <SeatStepper seats={seats} onChange={setSeats} />
          </>
        ) : (
          <>
            {onSale && (
              <span className={cards.save}>
                {t('You save {p0}', { p0: usd(listCents - payCents) })}
              </span>
            )}
            <span>{t('30-day money back guarantee.')}</span>
          </>
        )}
      </div>
      <CardButton
        lookupKey={lookupKey}
        extra={isTeams ? { seats } : undefined}
        onFailed={setCheckoutFailed}
      >
        {t(LICENSE_CTA[tier])}
        <ArrowIcon />
      </CardButton>
      <p className={cards.note}>
        {checkoutFailed && <CheckoutFailed className={cards.fail} />}
        {onSale && `${t('Discount applied at checkout.')} `}
        {t('One-time payment. Never renews.')}
        {isTeams && ` ${t('30-day money back guarantee.')}`}
        {onSale && (
          <OtherCodeButton
            lookupKey={lookupKey}
            extra={isTeams ? { seats } : undefined}
            onFailed={setCheckoutFailed}
          />
        )}
      </p>
      <div className={cards.body}>
        <CardRows
          rows={licenseRows(tier, seats, usd(prices.teams_seat.cents), locale)}
        />
        <p className={cards.foot}>
          {t('Want AI included? Add any Cloud plan on top.')}
        </p>
      </div>
    </article>
  )
}

interface CloudTier {
  name: CloudTierName
  points: number
  monthly: { price: string; lookupKey: string }
  /** None for a plan sold monthly only (Max, since 2026-12-14). */
  annual?: { price: string; perMonth: string; lookupKey: string }
}

// Tier data mirrors the in-app plan picker (PlansDialog / worker cloudTiers).
const CLOUD_TIERS: CloudTier[] = [
  {
    name: 'Starter',
    points: 250_000,
    monthly: { price: '$5', lookupKey: 'starter_monthly' },
    annual: { price: '$48', perMonth: '$4', lookupKey: 'starter_yearly' },
  },
  {
    name: 'Plus',
    points: 500_000,
    monthly: { price: '$10', lookupKey: 'monthly' },
    annual: { price: '$96', perMonth: '$8', lookupKey: 'yearly' },
  },
  {
    name: 'Pro',
    points: 2_500_000,
    monthly: { price: '$50', lookupKey: 'pro_monthly' },
    annual: { price: '$480', perMonth: '$40', lookupKey: 'pro_yearly' },
  },
  {
    name: 'Max',
    points: 5_000_000,
    monthly: { price: '$100', lookupKey: 'max_monthly' },
  },
]

/** "$1,200" in cents. */
function dollarCents(price: string): number {
  return Math.round(Number(price.replace(/[$,]/g, '')) * 100)
}

const CLOUD_TABS: { id: CloudTierName; tag?: string }[] = [
  { id: 'Starter' },
  { id: 'Plus' },
  { id: 'Pro', tag: 'Popular' },
  { id: 'Max' },
]

function CloudCard({
  billing,
  onBilling,
  sale,
  offer,
}: {
  billing: 'monthly' | 'annual'
  onBilling: (billing: 'monthly' | 'annual') => void
  /** A running sale takes `percentOff` off the first payment (the first month or year) only. */
  sale?: { badge: string; percentOff: number }
  offer: AffiliateOfferData | null
}) {
  const { t, locale } = useI18n()
  const [name, setName] = useState<CloudTierName>('Plus')
  const tier = CLOUD_TIERS.find((item) => item.name === name) ?? CLOUD_TIERS[0]
  // Max is sold monthly only: with yearly billing picked, its card stays monthly.
  const annual = billing === 'annual' ? tier.annual : undefined
  const lookupKey = annual ? annual.lookupKey : tier.monthly.lookupKey
  const [checkoutFailed, setCheckoutFailed] = useCheckoutFailed(lookupKey)
  const listPrice = annual ? annual.price : tier.monthly.price
  const listCents = dollarCents(listPrice)
  // Codex R2 #17 / Codex R3 #11: pick THIS Cloud tier's own winning offer via the shared quote helper.
  const planOffer = resolvePlanPricingOffer(offer, {
    label: name,
    isCloud: true,
    lookupKey,
    lines: [{ unitCents: listCents, quantity: 1 }],
    salePercentOff: sale?.percentOff ?? 0,
  })
  const activeBadge = planOffer
    ? planOffer.source === 'sale'
      ? sale?.badge
      : planOffer.source === 'friend' && planOffer.percentOff
      ? t('Friend discount −{p0}%', { p0: planOffer.percentOff })
      : planOffer.code
      ? planOffer.percentOff
        ? `${planOffer.code} −${planOffer.percentOff}%`
        : `${planOffer.code} −${usd(planOffer.amountOff ?? 0)}`
      : sale?.badge
    : undefined
  const hasDiscount = Boolean(planOffer && activeBadge)
  const firstCents = planOffer ? planOffer.finalCents : 0

  return (
    <article
      className={clsx(cards.card, cards.right)}
      aria-label={t('Cloud Plan')}
      data-spotlight
    >
      <CardKind cloud />
      <div className={cards.title}>
        <h3>{t('Cloud Plan')}</h3>
        {activeBadge && <span className={cards.badge}>{activeBadge}</span>}
      </div>
      <p className={cards.tagline}>
        {t('Monthly Cloud points for hosted AI models, no keys required.')}
      </p>
      <div className={cards.segSlot}>
        <TierSwitch<CloudTierName>
          label="Cloud plan tier"
          tabs={CLOUD_TABS}
          value={name}
          onChange={setName}
        />
      </div>
      <div className={cards.price} aria-live="polite" aria-atomic="true">
        {hasDiscount && (
          <s className={cards.was}>
            <span className="sr-only">{t('Original price ')}</span>
            {annual ? annual.perMonth : tier.monthly.price}
          </s>
        )}
        <span className={clsx(cards.amount, hasDiscount && cards.amountSm)}>
          {hasDiscount
            ? usd(annual ? Math.round(firstCents / 12) : firstCents)
            : annual
            ? annual.perMonth
            : tier.monthly.price}
        </span>
        <span className={cards.unit}>{t('/month')}</span>
      </div>
      <div className={cards.sub}>
        <span>
          {hasDiscount && planOffer ? (
            <span className={cards.save}>
              {planOffer.recurring
                ? t('You save {p0}', { p0: usd(planOffer.offCents) })
                : annual
                ? t('First year {p0}, then {p1}/year', {
                    p0: usd(firstCents),
                    p1: annual.price,
                  })
                : t('First month, then {p0}/month', {
                    p0: tier.monthly.price,
                  })}
            </span>
          ) : annual ? (
            t('Billed {p0}/year', { p0: annual.price })
          ) : billing === 'annual' ? (
            t('Billed monthly only')
          ) : (
            t('Billed monthly')
          )}
        </span>
        <BillingSwitch billing={billing} onBilling={onBilling} />
      </div>
      <CardButton lookupKey={lookupKey} onFailed={setCheckoutFailed}>
        {t('Subscribe to {p0}', { p0: t(tier.name) })}
        <ArrowIcon />
      </CardButton>
      <RenewalTerms
        amount={listPrice}
        period={annual ? 'year' : 'month'}
        className={cards.note}
        before={checkoutFailed && <CheckoutFailed className={cards.fail} />}
        after={
          hasDiscount && (
            <OtherCodeButton
              lookupKey={lookupKey}
              onFailed={setCheckoutFailed}
            />
          )
        }
      />
      <div className={cards.body}>
        <CardRows rows={cloudRows(tier, locale)} />
        <p className={cards.foot}>
          {t('Your own keys stay free and unlimited here too.')}
        </p>
      </div>
    </article>
  )
}

/**
 * `renderedAt` is when the static page was generated. License prices follow their schedule
 * (lifetime-pricing.ts) from that instant, then from the visitor's clock once the page loads.
 */
export function Pricing({ renderedAt }: { renderedAt: number }) {
  const { t, locale } = useI18n()

  const [billing, setBilling] = useState<'monthly' | 'annual'>('annual')
  const [licenseTier, setLicenseTier] = useState<LicenseTier>('Standard')
  const [now, setNow] = useState(renderedAt)
  useEffect(() => {
    setNow(Date.now())
    if (window.location.hash === '#pricing-teams') setLicenseTier('Teams')
  }, [])
  const sale = lifetimeSale(now)
  const offer = useAffiliateOffer()
  const saleBadge = sale ? t(sale.badge, { p0: sale.percentOff }) : undefined

  return (
    <section
      id="pricing"
      aria-label={t('Pricing')}
      className={clsx(styles.section, styles.pricingSection, cards.section)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={clsx(cards.aurora, sale && cards.auroraGold)}
        src={auroraBloom.src}
        width={auroraBloom.width}
        height={auroraBloom.height}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        draggable={false}
      />
      <div className={`${styles.sectionContainer} mx-auto`}>
        {sale ? (
          <div className={cards.heading} data-reveal>
            <p className={clsx(cards.eyebrow, cards.eyebrowGold)}>
              {t('Black Friday · Ends {p0}', { p0: saleLastDay(sale, locale) })}
            </p>
            <h2>{t('{p0}% off Lifetime and Cloud', { p0: sale.percentOff })}</h2>
            <p>
              {t(
                'Pay once and keep Enconvo for life, or take {p0}% off your first month or year of Cloud. The sale ends {p1}.',
                { p0: sale.percentOff, p1: saleLastDay(sale, locale) }
              )}
            </p>
          </div>
        ) : (
          <div className={cards.heading} data-reveal>
            <p className={cards.eyebrow}>{t('Pricing')}</p>
            <h2>{t('Free to start, Lifetime licenses, or Enconvo Cloud')}</h2>
            <p>
              {t(
                'Use Enconvo free with your own API keys or local models, buy a one-time Lifetime License to remove app limits, or add an Enconvo Cloud plan for monthly AI points.'
              )}
            </p>
          </div>
        )}
        {sale && <SaleCountdown sale={sale} renderedAt={renderedAt} />}

        <AffiliateOffer />

        <div className={cards.row} data-reveal>
          <FreeCard />
          <LicenseCard
            tier={licenseTier}
            onTier={setLicenseTier}
            now={now}
            saleBadge={saleBadge}
            salePercentOff={sale?.percentOff}
            offer={offer}
          />
          <CloudCard
            billing={billing}
            onBilling={setBilling}
            sale={
              sale && saleBadge
                ? { badge: saleBadge, percentOff: sale.percentOff }
                : undefined
            }
            offer={offer}
          />
        </div>

        <div className={cards.after}>
          <a className={cards.compare} href="#compare">
            {t('Compare all plans')}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 5v14m0 0-5-5m5 5 5-5" />
            </svg>
          </a>
          <p>
            {t(
              'Lifetime licenses and Cloud plans stack: combine a one-time license with any Cloud plan for monthly points, while keeping own-key and local AI unlimited.'
            )}{' '}
            <I18nText
              source={'Need more than 500 seats or private deployment? {p0}.'}
              values={{
                p0: (
                  <a href="mailto:support@enconvo.com">{t('Contact us')}</a>
                ),
              }}
            />
          </p>
        </div>

        <PlanComparison
          billing={billing}
          onBilling={setBilling}
          now={now}
          offer={offer}
          onChooseTeams={() => setLicenseTier('Teams')}
        />
      </div>
    </section>
  )
}

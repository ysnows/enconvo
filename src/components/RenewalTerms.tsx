import type { ReactNode } from 'react'
import { useI18n } from '@/i18n/I18nProvider'

export interface Renewal {
  /** What each renewal charges before tax, e.g. `$96`. */
  amount: string
  period: 'month' | 'year'
}

// The auto-renewal terms under a Cloud plan's button, on the homepage's pricing cards
// (components/Pricing.tsx) and on /cloud-pricing: what renews, how to cancel and when
// cancelling takes effect (the billing portal cancels at the end of the paid period). In the
// comparison table, `compact` keeps each column to its amount, and the table's foot says the
// rest once. Checkout repeats them beside Stripe's Subscribe button (lib/renewal-terms.ts).
export function RenewalTerms({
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

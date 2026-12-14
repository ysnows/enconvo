import { I18nText } from '@/i18n/I18nText'
import { withI18nProps } from '@/i18n/server'
import { canonicalUrl, countKey, localizePath } from '@/i18n/locale'
import { useI18n } from '@/i18n/I18nProvider'
import { getCloudPricingStructuredData, jsonLd } from '@/data/structuredData'
import { SITE_BUILT_AT, saleLastDay } from '@/components/Sale'
import { lifetimeSale, saleCents, usd } from '@/lib/lifetime-pricing'
import Head from 'next/head'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { BrandLockup } from '@/components/BrandLockup'
import { RenewalTerms } from '@/components/RenewalTerms'
import { startCheckout } from '@/lib/plan-checkout'
import {
  fetchPricingCatalog,
  type BillingFormula,
  type PricingCatalog,
  type PricingOffering,
  type TokenUsageKey,
} from '@/lib/cloud-pricing'
import { formatExactPoints } from '@/lib/cloud-pricing-format'
import {
  cloudPlanQuotasFrom,
  isDeepseekFlashOffering,
  type CloudPlanModelQuotas,
  type CloudPlanTierId,
  type CloudPlanTierName,
} from '@/lib/cloud-plan-quotas'
import { translateCatalogCopy } from '@/lib/cloud-pricing-copy'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'

const TOKEN_LABELS: Record<TokenUsageKey, string> = {
  textInputTokens: 'Text input',
  cachedTextInputTokens: 'Cached text input',
  imageInputTokens: 'Image input',
  cachedImageInputTokens: 'Cached image input',
  imageOutputTokens: 'Image output',
  inputTokens: 'Input',
  outputTokens: 'Output',
  cacheWriteTokens: '5m cache write',
  cacheWrite1hTokens: '1h cache write',
  cacheReadTokens: 'Cache read',
  cacheOutputTokens: 'Cache output',
}

function pricingFormats(locale: string) {
  const NUMBER = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 })
  const POINTS = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  const USD = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })
  const DATE_SHORT = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  return { NUMBER, POINTS, USD, DATE_SHORT }
}

function useNow(intervalMs: number = 60_000): Date {
  const [now, setNow] = useState<Date>(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

type PromotionStatus = {
  kind: 'active' | 'expired' | 'none'
  relative: string
  absolute: string
  unit?: 'min' | 'hm' | 'day'
  primary?: number
  secondary?: number
}

function formatPromotionEndsAt(
  endsAt: string | undefined,
  now: Date,
  locale = 'en'
): PromotionStatus {
  if (!endsAt) return { kind: 'none', relative: '', absolute: '' }
  const end = new Date(endsAt)
  if (Number.isNaN(end.getTime()))
    return { kind: 'none', relative: '', absolute: '' }
  const diffMs = end.getTime() - now.getTime()
  const absolute = pricingFormats(locale).DATE_SHORT.format(end)
  if (diffMs <= 0) return { kind: 'expired', relative: 'expired', absolute }
  const minutes = Math.floor(diffMs / 60_000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (diffMs < 60 * 60 * 1000) {
    const mins = Math.max(minutes, 1)
    return {
      kind: 'active',
      relative: `ends in ${mins} min`,
      absolute,
      unit: 'min',
      primary: mins,
    }
  }
  if (diffMs < 24 * 60 * 60 * 1000) {
    const remMinutes = minutes % 60
    return {
      kind: 'active',
      relative: `ends in ${hours}h ${remMinutes}m`.trim(),
      absolute,
      unit: 'hm',
      primary: hours,
      secondary: remMinutes,
    }
  }
  return {
    kind: 'active',
    relative: `ends in ${days} day${days === 1 ? '' : 's'}`,
    absolute,
    unit: 'day',
    primary: days,
  }
}

function localizedPromotionRelative(
  promotion: PromotionStatus,
  locale: string,
  t: (source: string, values?: Record<string, string | number>) => string
): string {
  if (promotion.kind === 'expired') return t('expired')
  if (promotion.kind !== 'active') return ''
  if (promotion.unit === 'min' && promotion.primary !== undefined) {
    return t('ends in {p0} min', { p0: promotion.primary })
  }
  if (
    promotion.unit === 'hm' &&
    promotion.primary !== undefined &&
    promotion.secondary !== undefined
  ) {
    return t('ends in {p0}h {p1}m', {
      p0: promotion.primary,
      p1: promotion.secondary,
    })
  }
  if (promotion.unit === 'day' && promotion.primary !== undefined) {
    return t(
      countKey(locale, promotion.primary, {
        one: 'ends in {p0} day',
        few: 'ends in {p0} days (2–4)',
        other: 'ends in {p0} days',
      }),
      { p0: promotion.primary }
    )
  }
  return t(promotion.relative)
}

function pointsForUsd(usd: number, usdPerPoint: number) {
  return usdPerPoint > 0 ? usd / usdPerPoint : 0
}

function isFreeFormula(formula: BillingFormula): boolean {
  if (formula.kind === 'provider-reported') return false
  if (formula.kind === 'hybrid') return formula.formulas.every(isFreeFormula)
  if (formula.kind === 'token') {
    const rates = [
      ...Object.values(formula.components),
      ...(formula.tiers || []).flatMap((tier) =>
        Object.values(tier.components)
      ),
    ]
    return rates.every((rate) => !rate || rate.usdPerMillion === 0)
  }
  return formula.usdPerUnit === 0
}

type Tier = CloudPlanTierId

/**
 * The catalog's categories by id, in the English the catalog sends. They are written out here so
 * the page's share of the translations carries them, which holds only strings found in the code.
 * A category the page doesn't know shows the catalog's own label.
 */
const CATEGORY_LABELS: Record<string, string> = {
  'language-models': 'Language models',
  image: 'Image',
  video: 'Video',
  'speech-audio': 'Speech & audio',
  'search-web': 'Search & web',
  'data-documents': 'Data & documents',
}

type OfferingPlanQuota =
  | {
      kind: 'flash'
      monthUsd: number
      fiveHoursUsd: number
      weekUsd: number
    }
  | {
      kind: 'four_more'
      monthUsd: number
    }

function offeringPlanQuota(
  offering: PricingOffering,
  quotas: CloudPlanModelQuotas
): OfferingPlanQuota | null {
  if (isDeepseekFlashOffering(offering)) {
    return {
      kind: 'flash',
      monthUsd: quotas.flash,
      fiveHoursUsd: quotas.fiveHours,
      weekUsd: quotas.week,
    }
  }
  if (offering.tierDiscounts && quotas.fourMore !== null) {
    return {
      kind: 'four_more',
      monthUsd: quotas.fourMore,
    }
  }
  return null
}

function FormulaSummary({
  offering,
  usdPerPoint,
  tierName,
  planQuota,
  promotion,
}: {
  offering: PricingOffering
  usdPerPoint: number
  tierName: string
  planQuota: OfferingPlanQuota | null
  promotion: PromotionStatus
}) {
  const { t, locale } = useI18n()
  const { POINTS, USD } = useMemo(() => pricingFormats(locale), [locale])

  const formula = offering.formula

  if (isFreeFormula(formula)) {
    if (promotion.kind === 'active') {
      return (
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="rounded border border-hairline-strong px-1.5 py-0.5 text-[12px] font-medium text-content">
              {t('Free')}
            </span>
            <span
              className="text-[11px] font-medium text-content-muted"
              title={promotion.absolute}
            >
              {localizedPromotionRelative(promotion, locale, t)}
            </span>
          </div>
          <div className="text-[11px] text-content-ash">
            {t('No points charged · ends ')}
            {promotion.absolute}
          </div>
        </div>
      )
    }
    return (
      <div className="flex items-center gap-2">
        <span className="rounded border border-hairline-strong px-1.5 py-0.5 text-[12px] font-medium text-content">
          {t('Free')}
        </span>
        <span className="text-[11px] text-content-ash">
          {t('No points charged')}
        </span>
      </div>
    )
  }

  if (formula.kind === 'token') {
    const entries = Object.entries(formula.components).filter(
      ([, rate]) => rate && rate.usdPerMillion > 0
    )
    const primary = entries[0]
    if (!primary) return <span className="text-content-muted">—</span>
    const [key, rate] = primary
    const listPoints = pointsForUsd(rate!.usdPerMillion, usdPerPoint)
    const tokenLabel = TOKEN_LABELS[key as TokenUsageKey] || key
    const translatedTokenLabel =
      locale === 'en' ? tokenLabel.toLowerCase() : t(tokenLabel)
    return (
      <div className="space-y-0.5">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
          <span className="text-[13px] font-medium text-content">
            {POINTS.format(listPoints)} {t(' pts')}
          </span>
          <span className="text-[11px] text-content-ash">
            {t('/ 1M {p0}', { p0: translatedTokenLabel })}
          </span>
        </div>
        {entries.length > 1 && (
          <div className="text-[11px] text-content-ash">
            {t(
              countKey(locale, entries.length - 1, {
                one: '+ {p0} more rate',
                few: '+ {p0} more rates (2–4)',
                other: '+ {p0} more rates',
              }),
              { p0: POINTS.format(entries.length - 1) }
            )}
          </div>
        )}
        {planQuota?.kind === 'flash' && (
          <div className="text-[11px] text-content-muted">
            {t('{p0}: {p1}/month (up to {p2} every 5 hours and {p3} a week)', {
              p0: t(tierName),
              p1: dollars(planQuota.monthUsd),
              p2: dollars(planQuota.fiveHoursUsd),
              p3: dollars(planQuota.weekUsd),
            })}
          </div>
        )}
        {planQuota?.kind === 'four_more' && (
          <div className="text-[11px] text-content-muted">
            {t('{p0}: {p1}/month', {
              p0: t(tierName),
              p1: dollars(planQuota.monthUsd),
            })}
          </div>
        )}
      </div>
    )
  }

  if (formula.kind === 'flat') {
    const points = pointsForUsd(formula.usdPerUnit, usdPerPoint)
    return (
      <div>
        <div className="text-[13px] font-medium text-content">
          {POINTS.format(points)} {t(' pts ')}
          <span className="text-[11px] font-normal text-content-ash">
            / {translateCatalogCopy(formula.unit, t)}
          </span>
        </div>
        <div className="text-[11px] text-content-ash">
          {USD.format(formula.usdPerUnit)} {t(' usage equivalent')}
        </div>
      </div>
    )
  }

  if (formula.kind === 'duration') {
    const multiplier =
      formula.unit === 'second' ? 3600 : formula.unit === 'minute' ? 60 : 1
    const hourlyUsd = formula.usdPerUnit * multiplier
    const points = pointsForUsd(hourlyUsd, usdPerPoint)
    return (
      <div>
        <div className="text-[13px] font-medium text-content">
          {POINTS.format(points)} {t(' pts ')}
          <span className="text-[11px] font-normal text-content-ash">
            {t('/ hour')}
          </span>
        </div>
        <div className="text-[11px] text-content-ash">
          {USD.format(hourlyUsd)} {t(' usage equivalent')}
        </div>
      </div>
    )
  }

  if (formula.kind === 'hybrid') {
    return (
      <span className="text-content-muted">
        {t('Multiple usage components')}
      </span>
    )
  }

  return (
    <span className="text-content-muted">
      {t('Actual provider-reported cost')}
    </span>
  )
}

function FormulaDetails({
  formula,
  usdPerPoint,
}: {
  formula: BillingFormula
  usdPerPoint: number
}) {
  const { t, locale } = useI18n()
  const { NUMBER, POINTS, USD } = useMemo(
    () => pricingFormats(locale),
    [locale]
  )

  if (formula.kind === 'token') {
    return (
      <div className="overflow-hidden rounded-md border border-hairline">
        {Object.entries(formula.components).map(
          ([key, rate]) =>
            rate && (
              <div
                key={key}
                className="grid grid-cols-[1fr_auto] gap-4 border-b border-hairline px-3 py-2 text-xs last:border-b-0"
              >
                <span className="text-content-muted">
                  {t(TOKEN_LABELS[key as TokenUsageKey] || key)}
                </span>
                <span className="text-right text-content">
                  {POINTS.format(pointsForUsd(rate.usdPerMillion, usdPerPoint))}{' '}
                  {t(' pts / 1M')}
                  <span className="ml-2 text-content-ash">
                    {USD.format(rate.usdPerMillion)}
                  </span>
                </span>
              </div>
            )
        )}
        {(formula.tiers || []).map((tier) => (
          <div
            key={tier.aboveTokens}
            className="border-t border-hairline bg-white/[0.025] px-3 py-2 text-xs text-content-muted"
          >
            <div className="mb-2">
              {t('Rates above ')}
              {NUMBER.format(tier.aboveTokens)} {t(' input tokens')}
              {tier.inputIncludesCacheRead ? t(' (including cache reads)') : ''}
            </div>
            {Object.entries(tier.components).map(
              ([key, rate]) =>
                rate && (
                  <div key={key} className="flex justify-between gap-4 py-1">
                    <span>{t(TOKEN_LABELS[key as TokenUsageKey] || key)}</span>
                    <span className="text-content">
                      {POINTS.format(
                        pointsForUsd(rate.usdPerMillion, usdPerPoint)
                      )}{' '}
                      {t(' pts / 1M ')}
                      <span className="ml-2 text-content-ash">
                        {USD.format(rate.usdPerMillion)}
                      </span>
                    </span>
                  </div>
                )
            )}
          </div>
        ))}
      </div>
    )
  }
  if (formula.kind === 'flat') {
    return (
      <p className="text-xs text-content-muted">
        <I18nText
          source={'Each {p0} costs {p1} points ({p2} usage equivalent).'}
          values={{
            p0: translateCatalogCopy(formula.unit, t),
            p1: POINTS.format(pointsForUsd(formula.usdPerUnit, usdPerPoint)),
            p2: USD.format(formula.usdPerUnit),
          }}
        />
      </p>
    )
  }
  if (formula.kind === 'duration') {
    return (
      <p className="text-xs text-content-muted">
        <I18nText
          source={
            'Measured in {p0}s{p1}. Components are summed before the final point rounding.'
          }
          values={{
            p0: translateCatalogCopy(formula.unit, t),
            p1: formula.billingQuantum
              ? t(' and rounded to {p0}-{p1} provider quanta', {
                  p0: formula.billingQuantum,
                  p1: translateCatalogCopy(formula.unit, t),
                })
              : '',
          }}
        />
      </p>
    )
  }
  if (formula.kind === 'hybrid') {
    return (
      <div className="space-y-2">
        {formula.formulas.map((part, index) => (
          <FormulaDetails
            key={index}
            formula={part}
            usdPerPoint={usdPerPoint}
          />
        ))}
      </div>
    )
  }
  return (
    <p className="text-xs text-content-muted">
      {t('The provider reports the actual cost after the request.')}
    </p>
  )
}

function PricingRow({
  offering,
  catalog,
  expanded,
  onToggle,
  tierName,
  tierQuotas,
  now,
}: {
  offering: PricingOffering
  catalog: PricingCatalog
  expanded: boolean
  onToggle: () => void
  tierName: string
  tierQuotas: CloudPlanModelQuotas
  now: Date
}) {
  const { t, locale } = useI18n()
  const { DATE_SHORT } = useMemo(() => pricingFormats(locale), [locale])

  const category = catalog.categories.find(
    (item) => item.id === offering.category
  )
  const promotion = formatPromotionEndsAt(
    offering.promotion?.endsAt,
    now,
    locale
  )
  const showPromoAccent =
    isFreeFormula(offering.formula) && promotion.kind === 'active'
  const planQuota = offeringPlanQuota(offering, tierQuotas)
  return (
    <div
      className={`group/row relative border-b border-hairline last:border-b-0 ${
        showPromoAccent
          ? 'before:absolute before:bottom-0 before:left-0 before:top-0 before:w-[2px] before:bg-signal-green/70'
          : ''
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="group grid w-full grid-cols-[minmax(0,1fr)_24px] items-start gap-x-3 gap-y-2 px-4 py-3 text-left transition hover:bg-white/[0.025] focus-visible:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-hairline-strong sm:grid-cols-[minmax(0,1.4fr)_minmax(96px,.55fr)_minmax(180px,.9fr)_28px] sm:items-center sm:gap-4 sm:px-5"
      >
        <div className="col-start-1 row-start-1 min-w-0 sm:col-auto sm:row-auto">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:flex-nowrap">
            <span className="text-sm font-medium text-content sm:truncate">
              {t(offering.title)}
            </span>
            {showPromoAccent && (
              <span
                className="shrink-0 rounded border border-hairline px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-content-body"
                title={t('Free until {p0}', { p0: promotion.absolute })}
              >
                {t('Limited')}
              </span>
            )}
            {offering.promotion?.type === 'new' && (
              <span className="shrink-0 rounded border border-hairline px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-content-body">
                {t('New')}
              </span>
            )}
            {planQuota && (
              <span className="shrink-0 rounded border border-hairline px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-content-muted">
                {t('{p0}/mo on {p1}', {
                  p0: dollars(planQuota.monthUsd),
                  p1: t(tierName),
                })}
              </span>
            )}
            {offering.status === 'preview' && (
              <span className="shrink-0 rounded border border-hairline px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-content-muted">
                {t('Preview')}
              </span>
            )}
            {offering.status === 'deprecated' && (
              <span className="shrink-0 rounded border border-hairline px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-content-ash">
                {t('Legacy')}
              </span>
            )}
          </div>
          <div className="mt-1 truncate text-[11px] text-content-ash">
            {category && t(CATEGORY_LABELS[category.id] ?? category.label)}
            <span className="sm:hidden"> · {offering.provider}</span>
          </div>
        </div>
        <div className="hidden truncate text-xs text-content-muted sm:block">
          {offering.provider}
        </div>
        <div className="col-span-2 row-start-2 min-w-0 text-xs sm:col-span-1 sm:row-auto">
          <FormulaSummary
            offering={offering}
            usdPerPoint={catalog.pointPolicy.usdPerPoint}
            tierName={tierName}
            planQuota={planQuota}
            promotion={promotion}
          />
        </div>
        <svg
          className={`col-start-2 row-start-1 mt-0.5 h-4 w-4 justify-self-end text-content-ash transition-transform duration-200 sm:col-auto sm:row-auto sm:mt-0 sm:justify-self-auto ${
            expanded ? 'rotate-180' : ''
          }`}
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </button>
      {expanded && (
        <div className="border-t border-hairline bg-white/[0.015] px-4 py-5 sm:px-5">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-content-ash">
                {t('Billing formula')}
              </div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-content-ash">
                {t('List price')}
              </div>
            </div>
            <div className="mt-3">
              <FormulaDetails
                formula={offering.formula}
                usdPerPoint={catalog.pointPolicy.usdPerPoint}
              />
            </div>
            {planQuota?.kind === 'flash' && (
              <div className="mt-3 space-y-1.5 rounded-md border border-hairline bg-canvas/60 px-3 py-2.5 text-xs leading-5 text-content">
                <p>
                  {t(
                    'On {p0}, your plan points cover up to {p1}/month of DeepSeek V4.1 Flash (up to {p2} every 5 hours and {p3} a week). Past a window, top-up points run at the same low rate first, then plan points at list price.',
                    {
                      p0: t(tierName),
                      p1: dollars(planQuota.monthUsd),
                      p2: dollars(planQuota.fiveHoursUsd),
                      p3: dollars(planQuota.weekUsd),
                    }
                  )}
                </p>
                <p className="text-content-muted">
                  {t(
                    'Welcome and top-up points run DeepSeek V4.1 Flash at 10× their value, with no 5-hour or weekly limit.'
                  )}
                </p>
              </div>
            )}
            {planQuota?.kind === 'four_more' && (
              <div className="mt-3 rounded-md border border-hairline bg-canvas/60 px-3 py-2.5 text-xs leading-5 text-content">
                {t(
                  'On {p0}, your plan points cover up to {p1}/month of this model. All model quotas share your monthly plan points.',
                  {
                    p0: t(tierName),
                    p1: dollars(planQuota.monthUsd),
                  }
                )}
              </div>
            )}
            {offering.description && (
              <p className="mt-3 text-xs leading-5 text-content-muted">
                {translateCatalogCopy(offering.description, t)}
              </p>
            )}
            {(offering.promotion || showPromoAccent) && (
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-hairline px-3 py-2 text-[12px] text-content-body">
                <span className="font-medium text-content">
                  {offering.promotion?.label
                    ? translateCatalogCopy(offering.promotion.label, t)
                    : t('Limited-time free')}
                </span>
                {offering.promotion?.startsAt && (
                  <span className="text-content-muted">
                    {t('from ')}
                    {DATE_SHORT.format(new Date(offering.promotion.startsAt))}
                  </span>
                )}
                {promotion.kind === 'active' && (
                  <span className="text-content-muted">
                    {t('until ')}
                    {promotion.absolute} ·{' '}
                    {localizedPromotionRelative(promotion, locale, t)}
                  </span>
                )}
                {promotion.kind === 'expired' && (
                  <span className="text-content-muted">
                    {t('ended ')}
                    {promotion.absolute}
                  </span>
                )}
              </div>
            )}
            {offering.source?.url && (
              <p className="mt-3 text-[11px] text-content-ash">
                {t('Source: ')}
                <a
                  href={localizePath(offering.source.url, locale)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-content-muted underline-offset-2 hover:text-content hover:underline"
                >
                  {t(offering.source.label)}
                </a>
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function CatalogSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-hairline">
      <div className="hidden h-9 border-b border-hairline bg-white/[0.025] sm:block" />
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <div
          key={row}
          className="grid grid-cols-[minmax(0,1fr)_24px] items-start gap-x-3 gap-y-2 border-b border-hairline px-4 py-3.5 last:border-b-0 sm:grid-cols-[minmax(0,1.4fr)_minmax(96px,.55fr)_minmax(180px,.9fr)_28px] sm:items-center sm:gap-4 sm:px-5"
        >
          <div className="col-start-1 row-start-1 space-y-1.5 sm:col-auto sm:row-auto">
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-white/[0.07]" />
            <div className="h-2.5 w-1/3 animate-pulse rounded bg-white/[0.04]" />
          </div>
          <div className="hidden h-3.5 w-3/4 animate-pulse rounded bg-white/[0.05] sm:block" />
          <div className="col-span-2 row-start-2 space-y-1.5 sm:col-span-1 sm:row-auto">
            <div className="h-3.5 w-1/2 animate-pulse rounded bg-white/[0.06]" />
            <div className="h-2.5 w-2/3 animate-pulse rounded bg-white/[0.04]" />
          </div>
          <div className="col-start-2 row-start-1 mt-0.5 h-3.5 w-3.5 justify-self-end animate-pulse rounded bg-white/[0.05] sm:col-auto sm:row-auto sm:mt-0 sm:justify-self-auto" />
        </div>
      ))}
    </div>
  )
}

// The Cloud plans as the pricing cards on the homepage sell them (CLOUD_TIERS and cloudRows in
// src/components/Pricing.tsx), with the same checkout lookup keys. Max is sold monthly only since
// 2026-12-14. Points and model dollar quotas come from the live catalog's planQuotas when it has
// them (src/lib/cloud-plan-quotas.ts); dictation time mirrors the Worker's CLOUD_FAST_TIERS.
interface CloudTierData {
  id: Tier
  name: CloudPlanTierName
  monthly: string
  monthlyCents: number
  monthlyLookupKey: string
  /** The yearly price; none for a plan sold monthly only. */
  annual?: string
  annualCents?: number
  annualPerMonth?: string
  annualLookupKey?: string
  allowancePoints: number
  devices: 3 | 5
  dictation: { day: string; month: string }
}

const TIERS: CloudTierData[] = [
  {
    id: 'starter',
    name: 'Starter',
    monthly: '$5',
    monthlyCents: 500,
    monthlyLookupKey: 'starter_monthly',
    annual: '$48',
    annualCents: 4800,
    annualPerMonth: '$4',
    annualLookupKey: 'starter_yearly',
    allowancePoints: 250_000,
    devices: 3,
    dictation: {
      day: '90 min',
      month: '30 h a month. On-device models are free and never counted.',
    },
  },
  {
    id: 'plus',
    name: 'Plus',
    monthly: '$10',
    monthlyCents: 1000,
    monthlyLookupKey: 'monthly',
    annual: '$96',
    annualCents: 9600,
    annualPerMonth: '$8',
    annualLookupKey: 'yearly',
    allowancePoints: 500_000,
    devices: 5,
    dictation: {
      day: '3 h',
      month: '50 h a month. On-device models are free and never counted.',
    },
  },
  {
    id: 'pro',
    name: 'Pro',
    monthly: '$50',
    monthlyCents: 5000,
    monthlyLookupKey: 'pro_monthly',
    annual: '$480',
    annualCents: 48000,
    annualPerMonth: '$40',
    annualLookupKey: 'pro_yearly',
    allowancePoints: 2_500_000,
    devices: 5,
    dictation: {
      day: '8 h',
      month: '80 h a month. On-device models are free and never counted.',
    },
  },
  {
    id: 'max',
    name: 'Max',
    monthly: '$100',
    monthlyCents: 10000,
    monthlyLookupKey: 'max_monthly',
    allowancePoints: 5_000_000,
    devices: 5,
    dictation: {
      day: '16 h',
      month: '160 h a month. On-device models are free and never counted.',
    },
  },
]

type Billing = 'monthly' | 'annual'

// The catalog lists this many rows until the visitor asks for all of them.
const ROW_LIMIT = 20

const dollars = (amount: number) => `$${amount.toLocaleString('en-US')}`

const KICKER = 'font-mono text-[11px] uppercase tracking-[0.2em] text-content-ash'
const SECTION_TITLE =
  'mt-4 font-serif text-[32px] font-normal leading-[1.15] text-content sm:text-[40px]'

// The FAQ's answers that hold whatever the live catalog says, as [question, answer]. The page's
// structured data carries them too (getCloudPricingStructuredData); the question about top-up
// points follows them on the page only, since its answer comes from the catalog.
const BILLING_FAQ = [
  [
    'When are points charged?',
    'Successful synchronous requests settle from their measured usage. Asynchronous jobs settle when a billable result is completed. Duplicate delivery is deduplicated before changing the balance.',
  ],
  [
    'What happens when a request fails?',
    'A request that fails before producing a billable provider outcome is not charged. If a provider confirms partial usage from an interrupted stream, that measured partial usage may be charged.',
  ],
  [
    'Why can the final charge vary between requests?',
    'Each response can contain different token counts, duration, generated units, cache usage, or provider-reported costs. Components are summed at full precision and rounded to whole points for the catalog charge; when a plan quota rate applies, it is applied and rounded with a 1-point minimum on positive paid charges.',
  ],
  [
    'How are refunds or billing corrections handled?',
    'Corrections are recorded as linked reversal entries so the original charge and its pricing snapshot remain auditable. Contact support if a settled charge does not match the service result.',
  ],
] as const

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-[3px] h-3.5 w-3.5 shrink-0 text-content-ash"
    >
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>
  )
}

/** One line of a plan card: what the plan gives, with a quieter note under it. */
function PlanRow({ children, note }: { children: ReactNode; note?: string }) {
  const { t } = useI18n()
  return (
    <li className="flex gap-3">
      <CheckIcon />
      <div className="min-w-0">
        <div className="text-[13px] leading-5 text-content-body">{children}</div>
        {note && (
          <div className="mt-0.5 text-[11px] leading-4 text-content-ash">
            {t(note)}
          </div>
        )}
      </div>
    </li>
  )
}

function Amount({ children }: { children: ReactNode }) {
  return <strong className="font-medium tabular-nums text-content">{children}</strong>
}

/**
 * A Cloud plan with its price, its Subscribe button and what it includes. The button's waiting
 * and failure states live on the page (`checkoutKey`, `failedKey`) so a card holds no state.
 */
function PlanCard({
  tier,
  billing,
  quotas,
  allowancePoints,
  saleNow,
  checkoutKey,
  failedKey,
  onSubscribe,
}: {
  tier: CloudTierData
  billing: Billing
  quotas: CloudPlanModelQuotas
  allowancePoints: number
  saleNow: number
  checkoutKey: string | null
  failedKey: string | null
  onSubscribe: (lookupKey: string) => void
}) {
  const { t, locale } = useI18n()
  // Max is sold monthly only: with yearly billing picked, its card stays monthly.
  const annual = billing === 'annual' && tier.annual ? tier : undefined
  const lookupKey = annual?.annualLookupKey ?? tier.monthlyLookupKey
  const sale = lifetimeSale(saleNow)
  const listPerMonth = annual?.annualPerMonth ?? tier.monthly
  const firstCents = sale
    ? saleCents(annual?.annualCents ?? tier.monthlyCents, saleNow)
    : 0
  const loading = checkoutKey === lookupKey
  const fourMoreOwnRow = quotas.fourMore !== null

  return (
    <article
      aria-label={t(tier.name)}
      className="flex flex-col rounded-2xl border border-hairline bg-surface p-6"
    >
      <h3 className="text-sm font-semibold text-content">{t(tier.name)}</h3>
      <div className="mt-5 flex flex-wrap items-baseline gap-x-1.5">
        <span className="font-serif text-[44px] leading-none tabular-nums text-content">
          {sale
            ? usd(annual ? Math.round(firstCents / 12) : firstCents)
            : listPerMonth}
        </span>
        <span className="text-sm text-content-muted">{t('/month')}</span>
        {sale && (
          <span className="text-xs text-content-ash">
            {t('Regular {p0}', { p0: listPerMonth })}
          </span>
        )}
      </div>
      <p className="mt-3 min-h-[16px] text-xs text-content-ash">
        {sale
          ? annual
            ? t('First year {p0}, then {p1}/year', {
                p0: usd(firstCents),
                p1: tier.annual,
              })
            : t('First month, then {p0}/month', { p0: tier.monthly })
          : annual
          ? t('Billed {p0}/year', { p0: tier.annual })
          : !tier.annual
          ? t('Billed monthly only')
          : t('Billed monthly')}
      </p>
      <button
        type="button"
        disabled={loading}
        onClick={() => onSubscribe(lookupKey)}
        className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-content px-4 text-sm font-semibold text-canvas transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hairline-strong focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:cursor-wait disabled:opacity-70"
      >
        {loading
          ? t('Going to checkout...')
          : t('Subscribe to {p0}', { p0: t(tier.name) })}
      </button>
      <RenewalTerms
        amount={(annual && tier.annual) || tier.monthly}
        period={annual ? 'year' : 'month'}
        className="mt-3 text-[11px] leading-4 text-content-ash"
        before={
          failedKey === lookupKey && (
            <span role="alert" className="mb-1 block font-medium text-signal-red">
              {t('Could not open checkout. Please try again.')}{' '}
            </span>
          )
        }
      />
      <ul className="mt-6 space-y-3.5 border-t border-hairline pt-6">
        {tier.id === 'starter' ? (
          <PlanRow note="Meetings, Live Talk, knowledge bases and automations. Sync starts at Plus.">
            {t('No feature caps')}
          </PlanRow>
        ) : (
          <PlanRow note="Every cap off, Sync and more, while you subscribe.">
            {t('Everything a license unlocks')}
          </PlanRow>
        )}
        <PlanRow note="The model amounts below share them.">
          <I18nText
            source={'{p0} points / month'}
            values={{ p0: <Amount>{formatExactPoints(allowancePoints, locale)}</Amount> }}
          />
        </PlanRow>
        <li className="flex gap-3">
          <CheckIcon />
          <div className="min-w-0">
            <div className="text-[13px] leading-5 text-content-body">
              <I18nText
                source={'{p0} of DeepSeek V4.1 Flash a month'}
                values={{ p0: <Amount>{dollars(quotas.flash)}</Amount> }}
              />
            </div>
            <div className="mt-0.5 text-[11px] leading-4 text-content-ash">
              {t('Up to {p0} every 5 hours and {p1} a week.', {
                p0: dollars(quotas.fiveHours),
                p1: dollars(quotas.week),
              })}
            </div>
          </div>
        </li>
        {quotas.fourMore !== null && (
          <PlanRow note="GLM-5.3 Flash, MiniMax M3.1 Flash, MiniMax M3 and DeepSeek V4 Pro.">
            <I18nText
              source={'{p0} of four more models a month'}
              values={{ p0: <Amount>{dollars(quotas.fourMore)}</Amount> }}
            />
          </PlanRow>
        )}
        <PlanRow
          note={
            fourMoreOwnRow
              ? 'GPT, Claude, Gemini, image, TTS and more.'
              : 'GPT, Claude, Gemini, GLM, MiniMax, DeepSeek V4 Pro, image and more.'
          }
        >
          <I18nText
            source={'{p0} of every other model a month'}
            values={{ p0: <Amount>{dollars(quotas.other)}</Amount> }}
          />
        </PlanRow>
        <PlanRow note={tier.dictation.month}>
          <I18nText
            source={'{p0} free Cloud Fast dictation a day'}
            values={{ p0: <Amount>{t(tier.dictation.day)}</Amount> }}
          />
        </PlanRow>
        <PlanRow>{t('No API keys needed')}</PlanRow>
        <PlanRow>
          <I18nText
            source={'{p0} devices'}
            values={{ p0: <Amount>{tier.devices}</Amount> }}
          />
        </PlanRow>
        <PlanRow>{t('Updates + priority support')}</PlanRow>
      </ul>
    </article>
  )
}

/** A two-way or four-way switch: ink on the chosen option, hairline around the group. */
function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { id: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg border border-hairline bg-canvas p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={`inline-flex h-8 items-center rounded-md px-3.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-hairline-strong ${
            value === option.id
              ? 'bg-content text-canvas'
              : 'text-content-muted hover:text-content'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export default function CloudPricingPage({
  renderedAt = SITE_BUILT_AT,
}: {
  renderedAt?: number
}) {
  const { t, locale } = useI18n()
  const [saleNow, setSaleNow] = useState(renderedAt)
  useEffect(() => {
    setSaleNow(Date.now())
  }, [])
  const sale = lifetimeSale(saleNow)
  const title = t('Cloud Pricing: Models & Point Rates | Enconvo')
  const description = t(
    'Compare live Enconvo Cloud point rates for chat LLMs, image and video generation, speech, web search, and document tools, plus Starter, Plus, Pro, and Max plans.'
  )
  const { POINTS } = useMemo(() => pricingFormats(locale), [locale])

  const [catalog, setCatalog] = useState<PricingCatalog | null>(null)
  const [loadError, setLoadError] = useState('')
  const [lastAttempt, setLastAttempt] = useState<Date | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [provider, setProvider] = useState('all')
  const [status, setStatus] = useState('all')
  const [showLegacy, setShowLegacy] = useState(false)
  const [freeOnly, setFreeOnly] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [activeTier, setActiveTier] = useState<Tier>('starter')
  const [billing, setBilling] = useState<Billing>('monthly')
  const [showAll, setShowAll] = useState(false)
  // The plan whose Subscribe button is opening checkout, and the one whose checkout didn't open.
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null)
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const planQuotas = useMemo(() => cloudPlanQuotasFrom(catalog), [catalog])
  const allowanceFor = (tier: CloudTierData) => {
    const live = catalog?.planQuotas?.tiers?.[tier.id]?.allowancePoints
    if (typeof live === 'number' && live > 0) return live
    return tier.id === 'plus' && catalog
      ? catalog.cloudPolicy.cloudPlanAllowancePoints
      : tier.allowancePoints
  }
  const selectedTier = TIERS.find((item) => item.id === activeTier) ?? TIERS[0]
  const selectedAllowancePoints = allowanceFor(selectedTier)
  // useNow holds state of its own, so it comes after every useState above.
  const now = useNow(60_000)

  useEffect(() => {
    const controller = new AbortController()
    setLoadError('')
    setLastAttempt(new Date())
    fetchPricingCatalog(controller.signal)
      .then(setCatalog)
      .catch((error) => {
        if (error.name !== 'AbortError') setLoadError(error.message)
      })
    return () => controller.abort()
  }, [reloadKey])

  const filteredOfferings = useMemo(() => {
    if (!catalog) return []
    const query = search.trim().toLocaleLowerCase(locale)
    const categoryText = new Map(
      catalog.categories.map((item) => {
        const english = CATEGORY_LABELS[item.id] ?? item.label
        return [item.id, `${item.id} ${english} ${t(english)}`]
      })
    )
    return catalog.offerings.filter((offering) => {
      if (!showLegacy && offering.status === 'deprecated') return false
      if (category !== 'all' && offering.category !== category) return false
      if (provider !== 'all' && offering.provider !== provider) return false
      if (status !== 'all' && offering.status !== status) return false
      if (freeOnly && !isFreeFormula(offering.formula)) return false
      if (
        query &&
        !`${offering.title} ${t(offering.title)} ${offering.provider} ${
          categoryText.get(offering.category) ?? offering.category
        }`
          .toLocaleLowerCase(locale)
          .includes(query)
      )
        return false
      return true
    })
  }, [catalog, category, provider, search, showLegacy, status, freeOnly, locale, t])
  const visibleOfferings = showAll
    ? filteredOfferings
    : filteredOfferings.slice(0, ROW_LIMIT)

  // What the hero's summary counts: the services on offer now, legacy ones left out.
  const currentOfferings = catalog
    ? catalog.offerings.filter((offering) => offering.status !== 'deprecated')
    : []
  const providerCount = new Set(currentOfferings.map((offering) => offering.provider))
    .size
  const updatedOn = catalog
    ? new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(catalog.updatedAt))
    : ''

  const hasActiveFilters =
    search.trim() !== '' ||
    category !== 'all' ||
    provider !== 'all' ||
    status !== 'all' ||
    showLegacy ||
    freeOnly

  const clearFilters = useCallback(() => {
    setSearch('')
    setCategory('all')
    setProvider('all')
    setStatus('all')
    setShowLegacy(false)
    setFreeOnly(false)
  }, [])

  const subscribe = async (lookupKey: string) => {
    setCheckoutKey(lookupKey)
    setFailedKey(null)
    const leaving = await startCheckout(lookupKey, locale, undefined, 'cloud_pricing')
    if (!leaving) setFailedKey(lookupKey)
    setCheckoutKey(null)
  }

  const summaryValue = (value: ReactNode) =>
    catalog ? (
      value
    ) : (
      <span className="inline-block h-3 w-12 animate-pulse rounded bg-white/[0.07]" />
    )

  return (
    <div className="min-h-screen bg-canvas text-content">
      <Head>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link
          rel="canonical"
          href={canonicalUrl('/cloud-pricing', locale)}
          key="canonical"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLd(
              getCloudPricingStructuredData(
                locale,
                t,
                renderedAt,
                title,
                description,
                BILLING_FAQ
              )
            ),
          }}
        />
      </Head>

      <header className="bg-canvas/85 sticky top-0 z-40 border-b border-hairline backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label={t('Enconvo home')}
            className="flex items-center transition-opacity hover:opacity-80"
          >
            <BrandLockup size={20} wordmarkClassName="text-content" />
          </Link>
          <nav
            aria-label={t('Global')}
            className="flex items-center gap-1 text-xs"
          >
            <a
              href="#plans"
              className="inline-flex h-11 items-center rounded-md px-3 text-content-muted transition hover:text-content"
            >
              {t('Plans')}
            </a>
            <Link
              href="/cloud-points"
              prefetch={false}
              className="inline-flex h-9 items-center rounded-md border border-hairline px-3 text-content transition hover:border-hairline-strong"
            >
              {t('Top up points')}
            </Link>
            <LanguageSwitcher />
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-6 sm:pb-24 sm:pt-24 lg:px-8">
          <div className="grid items-end gap-12 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16">
            <div>
              <p className={KICKER}>{t('Enconvo Cloud')}</p>
              <h1 className="mt-5 max-w-3xl font-serif text-[44px] font-normal leading-[1.06] text-content sm:text-[64px]">
                {t('Enconvo Cloud pricing')}{' '}
                <span className="block text-content-muted">
                  {t('for every model and service')}
                </span>
              </h1>
              <p className="mt-7 max-w-2xl text-base leading-7 text-content-body sm:text-[17px]">
                {t(
                  'Run hosted chat, image, video, speech, search, and document models inside Enconvo without managing provider API keys. Every rate below comes directly from the live billing catalog, with monthly model quotas for Starter, Plus, Pro, and Max.'
                )}
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <a
                  href="#plans"
                  className="inline-flex h-11 items-center rounded-lg bg-content px-5 text-sm font-semibold text-canvas transition hover:bg-white"
                >
                  {t('View Cloud plans')}
                </a>
                <Link
                  href="/cloud-points"
                  prefetch={false}
                  className="inline-flex h-11 items-center rounded-lg border border-hairline px-5 text-sm font-medium text-content transition hover:border-hairline-strong"
                >
                  {t('Top up points')}
                </Link>
              </div>
            </div>
            <aside className="rounded-2xl border border-hairline bg-surface p-6 sm:p-7">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-content-ash">
                {t('Point conversion')}
              </p>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-serif text-5xl tabular-nums text-content">
                  {catalog
                    ? POINTS.format(catalog.pointPolicy.pointsPerUsd)
                    : '—'}
                </span>
                <span className="text-sm text-content-muted">{t('points')}</span>
              </div>
              <p className="mt-1.5 text-sm text-content-ash">
                {t('= $1.00 USD usage equivalent')}
              </p>
              <dl className="mt-6 divide-y divide-hairline border-y border-hairline text-sm">
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-content-muted">{t('Models and services')}</dt>
                  <dd className="tabular-nums text-content">
                    {summaryValue(POINTS.format(currentOfferings.length))}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-content-muted">{t('Providers')}</dt>
                  <dd className="tabular-nums text-content">
                    {summaryValue(POINTS.format(providerCount))}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-content-muted">{t('Plans')}</dt>
                  <dd className="tabular-nums text-content">
                    {TIERS[0].monthly}–{TIERS[TIERS.length - 1].monthly}
                    <span className="text-content-muted">{t('/month')}</span>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-content-muted">{t('Updated')}</dt>
                  <dd className="tabular-nums text-content">{summaryValue(updatedOn)}</dd>
                </div>
              </dl>
              <p className="mt-4 text-[11px] leading-5 text-content-ash">
                {t(
                  'USD values are usage equivalents for comparison, not a separate checkout. Formula components stay at full precision and round to whole points for the catalog total (1-point minimum on positive paid charges).'
                )}
              </p>
            </aside>
          </div>
        </section>

        <section
          id="plans"
          className="scroll-mt-14 border-t border-hairline bg-surface/40"
        >
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-3">
                  <p className={KICKER}>{t('Plans')}</p>
                  {sale && (
                    <span className="rounded border border-hairline-strong px-2 py-0.5 text-[11px] font-medium text-content">
                      {t(sale.badge, { p0: sale.percentOff })} ·{' '}
                      {t('Ends {p0}', { p0: saleLastDay(sale, locale) })}
                    </span>
                  )}
                </div>
                <h2 className={SECTION_TITLE}>
                  {t('Enconvo Cloud subscription plans')}
                </h2>
                <p className="mt-4 text-sm leading-6 text-content-muted">
                  {t(
                    'Every Enconvo Cloud plan unlocks hosted AI with no API keys required and lifts Free feature caps — Desktop Sync starts at Plus. Higher tiers include larger monthly point allowances and monthly model quotas for DeepSeek V4.1 Flash and four more models.'
                  )}
                </p>
              </div>
              <div className="flex flex-col items-start gap-2 lg:items-end">
                <Segmented<Billing>
                  label={t('Billing')}
                  options={[
                    { id: 'monthly', label: t('Monthly') },
                    { id: 'annual', label: t('Annual') },
                  ]}
                  value={billing}
                  onChange={(next) => {
                    setBilling(next)
                    setFailedKey(null)
                  }}
                />
                <p className="text-[11px] text-content-ash">
                  {t('Annual billing, save 20%')}
                </p>
              </div>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {TIERS.map((tier) => (
                <PlanCard
                  key={tier.id}
                  tier={tier}
                  billing={billing}
                  quotas={planQuotas[tier.id]}
                  allowancePoints={allowanceFor(tier)}
                  saleNow={saleNow}
                  checkoutKey={checkoutKey}
                  failedKey={failedKey}
                  onSubscribe={subscribe}
                />
              ))}
            </div>
            <div className="mt-6 flex flex-col gap-2 text-xs text-content-ash sm:flex-row sm:items-center sm:justify-between">
              <p>{t('Your own keys stay free and unlimited here too.')}</p>
              <Link
                href="/#pricing"
                className="text-content-muted underline-offset-4 hover:text-content hover:underline"
              >
                {t('Compare all Enconvo plans →')}
              </Link>
            </div>
          </div>
        </section>

        <section
          id="rates"
          className="mx-auto max-w-7xl scroll-mt-14 px-4 py-20 sm:px-6 sm:py-24 lg:px-8"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className={KICKER}>{t('Catalog')}</p>
              <h2 className={SECTION_TITLE}>
                {t('Live model and service point rates')}
              </h2>
              <p className="mt-4 text-sm leading-6 text-content-muted">
                {t(
                  'Browse active and preview models across chat, image, video, speech, and web search. Select Starter, Plus, Pro, or Max above to preview its monthly model quotas beside list prices, then expand any row for its billing formula.'
                )}
              </p>
            </div>
            {catalog && (
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-content-ash">
                <span className="h-1.5 w-1.5 rounded-full bg-signal-green" />
                {t('Updated')} {updatedOn}
              </div>
            )}
          </div>

          <div className="mt-10 rounded-xl border border-hairline bg-surface/60">
            <div className="flex flex-col gap-3 border-b border-hairline p-3 sm:flex-row sm:items-center sm:justify-between">
              <Segmented<Tier>
                label={t('Cloud plan tier')}
                options={TIERS.map((tier) => ({ id: tier.id, label: t(tier.name) }))}
                value={activeTier}
                onChange={setActiveTier}
              />
              <div className="flex items-baseline gap-2 px-1 text-xs text-content-muted">
                <span>{t('{p0} monthly allowance', { p0: t(selectedTier.name) })}</span>
                <span className="font-medium tabular-nums text-content">
                  {POINTS.format(selectedAllowancePoints)}
                  {t(' pts / mo')}
                </span>
              </div>
            </div>
            <div className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,180px)]">
                <label className="relative block">
                  <span className="sr-only">{t('Search services')}</span>
                  <svg
                    className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-content-ash"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    aria-hidden="true"
                  >
                    <circle cx="8.5" cy="8.5" r="5.5" />
                    <path d="m13 13 4 4" />
                  </svg>
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t('Search models, providers, or services')}
                    className="h-11 w-full rounded-md border border-hairline bg-canvas pl-9 pr-3 text-sm text-content outline-none transition placeholder:text-content-ash focus:border-hairline-strong"
                  />
                </label>
                <select
                  value={provider}
                  onChange={(event) => setProvider(event.target.value)}
                  className="h-11 rounded-md border border-hairline bg-canvas px-3 text-sm text-content outline-none transition focus:border-hairline-strong"
                  aria-label={t('Filter by provider')}
                >
                  <option value="all">{t('All providers')}</option>
                  {catalog?.providers.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={status}
                  onChange={(event) => {
                    const next = event.target.value
                    setStatus(next)
                    if (next === 'deprecated') setShowLegacy(true)
                  }}
                  className="h-11 rounded-md border border-hairline bg-canvas px-3 text-sm text-content outline-none transition focus:border-hairline-strong"
                  aria-label={t('Filter by service status')}
                >
                  <option value="all">{t('All statuses')}</option>
                  <option value="active">{t('Active')}</option>
                  <option value="preview">{t('Preview')}</option>
                  <option value="deprecated">{t('Legacy')}</option>
                </select>
                <label className="flex h-11 cursor-pointer items-center gap-2 rounded-md px-2 text-xs text-content-muted transition hover:text-content">
                  <input
                    type="checkbox"
                    checked={freeOnly}
                    onChange={(event) => setFreeOnly(event.target.checked)}
                    className="h-4 w-4 rounded border-hairline bg-canvas accent-white"
                  />
                  <span>{t('Free services only')}</span>
                </label>
                <label className="flex h-11 cursor-pointer items-center gap-2 rounded-md px-2 text-xs text-content-muted transition hover:text-content">
                  <input
                    type="checkbox"
                    checked={showLegacy}
                    onChange={(event) => {
                      const checked = event.target.checked
                      setShowLegacy(checked)
                      if (!checked && status === 'deprecated') setStatus('all')
                    }}
                    className="h-4 w-4 rounded border-hairline bg-canvas accent-white"
                  />
                  {t('Show legacy')}
                </label>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex h-11 items-center rounded-md px-3 text-xs text-content-muted underline-offset-2 transition hover:text-content hover:underline"
                  >
                    {t('Clear filters')}
                  </button>
                )}
              </div>
            </div>

            <div className="-mt-1 flex gap-1 overflow-x-auto px-3 pb-3">
              <button
                type="button"
                onClick={() => setCategory('all')}
                aria-pressed={category === 'all'}
                className={`inline-flex h-8 items-center whitespace-nowrap rounded-md border px-3 text-[12px] font-medium transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-hairline-strong ${
                  category === 'all'
                    ? 'border-content bg-content text-canvas'
                    : 'border-transparent text-content-muted hover:border-hairline hover:text-content'
                }`}
              >
                {t('All')}
              </button>
              {catalog?.categories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  aria-pressed={category === item.id}
                  className={`inline-flex h-8 items-center whitespace-nowrap rounded-md border px-3 text-[12px] font-medium transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-hairline-strong ${
                    category === item.id
                      ? 'border-content bg-content text-canvas'
                      : 'border-transparent text-content-muted hover:border-hairline hover:text-content'
                  }`}
                >
                  {t(CATEGORY_LABELS[item.id] ?? item.label)}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            {!catalog && !loadError && <CatalogSkeleton />}
            {loadError && (
              <div className="rounded-xl border border-hairline bg-surface/60 px-5 py-12 text-center">
                <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full border border-hairline text-signal-red">
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    aria-hidden="true"
                  >
                    <path d="M10 6v4m0 4h.01M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Z" />
                  </svg>
                </div>
                <p className="text-sm font-medium text-content">
                  {t(loadError)}
                </p>
                <p className="mt-1 text-xs text-content-muted">
                  {t(
                    "We don't show cached or guessed prices when the billing catalog is unavailable."
                  )}
                </p>
                {lastAttempt && (
                  <p className="mt-2 text-[11px] text-content-ash">
                    <I18nText
                      source={'Last attempted {p0}'}
                      values={{ p0: lastAttempt.toLocaleString(locale) }}
                    />
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setReloadKey((key) => key + 1)}
                  className="mt-5 inline-flex h-10 items-center rounded-lg bg-content px-4 text-xs font-semibold text-canvas transition hover:bg-white"
                >
                  {t('Try again')}
                </button>
              </div>
            )}
            {catalog && (
              <div className="overflow-hidden rounded-xl border border-hairline bg-surface/40">
                <div className="hidden border-b border-hairline px-5 py-2.5 sm:grid sm:grid-cols-[minmax(0,1.4fr)_minmax(96px,.55fr)_minmax(180px,.9fr)_28px] sm:gap-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-content-ash">
                    {t('Service')}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-content-ash">
                    {t('Provider')}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-content-ash">
                    {t('List price')}
                  </span>
                  <span />
                </div>
                {visibleOfferings.length > 0 ? (
                  visibleOfferings.map((offering) => (
                    <PricingRow
                      key={offering.id}
                      offering={offering}
                      catalog={catalog}
                      expanded={expandedId === offering.id}
                      onToggle={() =>
                        setExpandedId((current) =>
                          current === offering.id ? null : offering.id
                        )
                      }
                      tierName={selectedTier.name}
                      tierQuotas={planQuotas[selectedTier.id]}
                      now={now}
                    />
                  ))
                ) : (
                  <div className="px-5 py-16 text-center">
                    <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full border border-hairline text-content-ash">
                      <svg
                        className="h-5 w-5"
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        aria-hidden="true"
                      >
                        <circle cx="8.5" cy="8.5" r="5.5" />
                        <path d="m13 13 4 4" />
                      </svg>
                    </div>
                    <p className="text-sm font-medium text-content">
                      {t('No services match these filters.')}
                    </p>
                    <p className="mt-1 text-xs text-content-muted">
                      {t('Try a different category, provider, or search term.')}
                    </p>
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="mt-4 inline-flex h-10 items-center rounded-lg border border-hairline px-4 text-xs font-medium text-content transition hover:border-hairline-strong"
                    >
                      {t('Clear all filters')}
                    </button>
                  </div>
                )}
                {filteredOfferings.length > ROW_LIMIT && (
                  <button
                    type="button"
                    onClick={() => {
                      if (showAll) {
                        document
                          .getElementById('rates')
                          ?.scrollIntoView({ block: 'start' })
                      }
                      setShowAll(!showAll)
                    }}
                    className="flex h-12 w-full items-center justify-center gap-2 border-t border-hairline text-xs font-medium text-content-muted transition hover:bg-white/[0.025] hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-hairline-strong"
                  >
                    {showAll
                      ? t('Show fewer')
                      : t('Show all {p0}', {
                          p0: POINTS.format(filteredOfferings.length),
                        })}
                    <svg
                      className={`h-3.5 w-3.5 transition-transform ${showAll ? 'rotate-180' : ''}`}
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <path d="m5 7.5 5 5 5-5" />
                    </svg>
                  </button>
                )}
              </div>
            )}
            {catalog && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-content-ash">
                <span>
                  {t(
                    countKey(locale, catalog.offerings.length, {
                      one: '{p0} of {p1} offering visible',
                      few: '{p0} of {p1} offerings visible (2–4)',
                      other: '{p0} of {p1} offerings visible',
                    }),
                    {
                      p0: POINTS.format(visibleOfferings.length),
                      p1: POINTS.format(catalog.offerings.length),
                    }
                  )}
                </span>
                <span className="font-mono opacity-70">
                  {t('Catalog ')}
                  {catalog.catalogVersion.slice(7, 23)}…
                </span>
              </div>
            )}
          </div>
        </section>

        {catalog && (
          <section id="policy" className="border-t border-hairline bg-surface/40">
            <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
              <div className="max-w-2xl">
                <p className={KICKER}>{t('Cloud point policy')}</p>
                <h2 className={SECTION_TITLE}>
                  {t('How Enconvo Cloud points work')}
                </h2>
                <p className="mt-4 text-sm leading-6 text-content-muted">
                  {t(
                    'Enconvo Cloud converts usage into points at 50,000 points per $1.00 USD usage equivalent. The allowance and expiration rules below come directly from the live billing catalog.'
                  )}
                </p>
              </div>
              <div className="mt-10 grid overflow-hidden rounded-xl border border-hairline bg-canvas/60 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    value: POINTS.format(selectedAllowancePoints),
                    label: t(
                      '{p0} plan points are added for each monthly allowance period.',
                      { p0: t(selectedTier.name) }
                    ),
                    large: true,
                    translatedLabel: true,
                  },
                  {
                    value: 'Monthly reset',
                    label:
                      'Unused subscription allowance does not roll over and expires when the allowance resets.',
                    large: false,
                    translatedLabel: false,
                  },
                  {
                    value: 'Subscription first',
                    label:
                      'Charges spend the monthly plan allowance before purchased top-up points. Past a DeepSeek V4.1 Flash 5-hour or weekly window, top-up points run at the same low rate first, then plan points at list price.',
                    large: false,
                    translatedLabel: false,
                  },
                  {
                    value: 'Top-ups stay',
                    label:
                      'Purchased top-up points do not expire, but cannot be transferred or redeemed for cash.',
                    large: false,
                    translatedLabel: false,
                  },
                ].map((card, i) => (
                  <div
                    key={i}
                    className="border-b border-hairline p-6 last:border-b-0 sm:border-r lg:border-b-0 lg:last:border-r-0"
                  >
                    <div
                      className={
                        card.large
                          ? 'font-serif text-3xl tabular-nums text-content'
                          : 'pt-2 text-sm font-medium text-content'
                      }
                    >
                      {card.large ? card.value : t(card.value)}
                    </div>
                    <p className="mt-3 text-xs leading-5 text-content-muted">
                      {card.translatedLabel ? card.label : t(card.label)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="border-t border-hairline">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="grid gap-14 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
              <div>
                <p className={KICKER}>{t('How billing works')}</p>
                <h2 className={SECTION_TITLE}>
                  {t('How point settlement is calculated')}
                </h2>
                <p className="mt-4 text-sm leading-6 text-content-muted">
                  {t(
                    'Every settled charge records the exact formula, measured usage, and catalog version that produced it.'
                  )}
                </p>
                <ol className="mt-10 space-y-7">
                  {[
                    {
                      n: '01',
                      title: 'Measure usage',
                      text: 'The provider reports tokens, generated units, duration, or actual cost.',
                    },
                    {
                      n: '02',
                      title: 'Evaluate catalog',
                      text: 'Provider quanta are applied first. All formula components are summed at full precision and rounded to whole points for the catalog total.',
                    },
                    {
                      n: '03',
                      title: 'Settle points',
                      text: 'Plan model quotas and DeepSeek V4.1 Flash 5-hour and weekly windows apply at settlement with a 1-point minimum on positive paid charges; welcome and top-up points run Flash at 10× their value with no windows. Each settled charge is written with an immutable billing snapshot.',
                    },
                  ].map((step) => (
                    <li key={step.n} className="flex gap-5">
                      <span className="w-6 shrink-0 pt-0.5 font-mono text-[11px] text-content-ash">
                        {step.n}
                      </span>
                      <div className="border-l border-hairline pl-5">
                        <h3 className="text-sm font-medium text-content">
                          {t(step.title)}
                        </h3>
                        <p className="mt-1.5 text-xs leading-5 text-content-muted">
                          {t(step.text)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              <div>
                <p className={KICKER}>{t('FAQ')}</p>
                <h2 className={SECTION_TITLE}>
                  {t('Cloud billing, failures, and point expiration')}
                </h2>
                <div className="mt-10 divide-y divide-hairline border-y border-hairline">
                  {[
                    ...BILLING_FAQ,
                    [
                      'Do top-up points expire?',
                      catalog
                        ? t(
                            'Purchased top-up points do not expire until used. The {p0} monthly allowance ({p1} points) resets each month and unused allowance does not roll over.',
                            {
                              p0: t(selectedTier.name),
                              p1: POINTS.format(selectedAllowancePoints),
                            }
                          )
                        : 'Point policy is shown only when the live billing catalog is available.',
                    ] as const,
                  ].map(([question, answer], idx) => (
                    <details key={question} className="group py-5">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-content transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-hairline-strong">
                        <span>{t(question)}</span>
                        <span
                          aria-hidden="true"
                          className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-hairline text-content-ash transition group-open:rotate-45 group-open:border-hairline-strong"
                        >
                          <svg
                            className="h-3 w-3"
                            viewBox="0 0 12 12"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                          >
                            <path d="M6 1.5v9M1.5 6h9" />
                          </svg>
                        </span>
                      </summary>
                      <p className="max-w-2xl pt-3 text-xs leading-6 text-content-muted">
                        {idx < BILLING_FAQ.length || !catalog
                          ? t(answer)
                          : answer}
                      </p>
                    </details>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-hairline">
          <div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 px-4 py-20 sm:px-6 lg:flex-row lg:items-end lg:px-8 lg:py-24">
            <div className="max-w-xl">
              <h2 className="font-serif text-[32px] font-normal leading-[1.15] text-content sm:text-[40px]">
                {t('Ready to use Enconvo Cloud?')}
              </h2>
              <p className="mt-4 text-sm leading-6 text-content-muted">
                {t(
                  'Pick a monthly or annual Cloud plan for included points and add top-up packs whenever you need extra capacity. Cancel anytime, and purchased top-up points never expire.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href="#plans"
                className="inline-flex h-11 items-center rounded-lg bg-content px-5 text-sm font-semibold text-canvas transition hover:bg-white"
              >
                {t('View Cloud plans')}
              </a>
              <Link
                href="/cloud-points"
                prefetch={false}
                className="inline-flex h-11 items-center rounded-lg border border-hairline px-5 text-sm font-medium text-content transition hover:border-hairline-strong"
              >
                {t('Top up points')}
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

// Regenerated hourly so any running sale in the cards and JSON-LD ends on schedule.
export const getStaticProps = withI18nProps(
  async () => ({
    props: { renderedAt: Date.now() },
    revalidate: 3600,
  }),
  '/cloud-pricing'
)

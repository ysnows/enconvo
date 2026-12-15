export type CloudPlanTierId = 'starter' | 'plus' | 'pro' | 'max'
export type CloudPlanTierName = 'Starter' | 'Plus' | 'Pro' | 'Max'

export interface CatalogTierPlanQuota {
  tier: CloudPlanTierId
  allowancePoints: number
  deepseekMonthUsd: number
  deepseekFiveHourUsd: number
  deepseekWeekUsd: number
  boostMonthUsd: number | null
  boostModels: string[]
  otherMonthUsd: number
}

export interface CatalogPlanQuotas {
  deepseekMultiplier: number
  boostModels: string[]
  tiers: Partial<Record<CloudPlanTierId, CatalogTierPlanQuota>>
}

/**
 * Monthly model quotas in US dollars at list price for one Cloud plan.
 * All model groups share the plan's monthly points: what one model uses leaves less for the others.
 * Mirrors the Worker's `cloudPlanQuotas` (`envonvo.api.workers/src/billing/deepseek_quota.ts`).
 */
export interface CloudPlanModelQuotas {
  flash: number
  fiveHours: number
  week: number
  /** Monthly USD quota for the four models where the plan prices them below every other model (Pro, Max); null on Starter/Plus. */
  fourMore: number | null
  other: number
}

/** Fallback monthly dollar quotas when the public pricing catalog hasn't loaded or omits `planQuotas`. */
export const DEFAULT_CLOUD_PLAN_QUOTAS: Readonly<
  Record<CloudPlanTierId, CloudPlanModelQuotas>
> = {
  starter: { flash: 50, fiveHours: 10, week: 25, fourMore: null, other: 5 },
  plus: { flash: 100, fiveHours: 20, week: 50, fourMore: null, other: 10 },
  pro: { flash: 500, fiveHours: 100, week: 250, fourMore: 100, other: 50 },
  max: { flash: 1000, fiveHours: 200, week: 500, fourMore: 400, other: 100 },
}

export const CLOUD_PLAN_TIERS_BY_NAME: Readonly<
  Record<CloudPlanTierName, CloudPlanTierId>
> = {
  Starter: 'starter',
  Plus: 'plus',
  Pro: 'pro',
  Max: 'max',
}

const PLAN_TIER_IDS: readonly CloudPlanTierId[] = [
  'starter',
  'plus',
  'pro',
  'max',
]

const positiveNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined

/** Whether a catalog offering is DeepSeek V4.1 Flash (covered by Flash's monthly plan quota and 60%-off own-point rate). */
export function isDeepseekFlashOffering(offering: { id: string }): boolean {
  return (
    offering.id === 'deepseek-flash' ||
    offering.id.endsWith('.deepseek-flash')
  )
}

/** Live plan quotas from the public pricing catalog, falling back per tier to `DEFAULT_CLOUD_PLAN_QUOTAS`. */
export function cloudPlanQuotasFrom(
  catalog?: { planQuotas?: CatalogPlanQuotas } | null
): Record<CloudPlanTierId, CloudPlanModelQuotas> {
  const result: Record<CloudPlanTierId, CloudPlanModelQuotas> = {
    ...DEFAULT_CLOUD_PLAN_QUOTAS,
  }
  const tiers = catalog?.planQuotas?.tiers
  if (!tiers || typeof tiers !== 'object') return result
  for (const tier of PLAN_TIER_IDS) {
    const entry = tiers[tier]
    if (!entry) continue
    const flash = positiveNumber(entry.deepseekMonthUsd)
    const fiveHours = positiveNumber(entry.deepseekFiveHourUsd)
    const week = positiveNumber(entry.deepseekWeekUsd)
    const other = positiveNumber(entry.otherMonthUsd)
    if (
      flash === undefined ||
      fiveHours === undefined ||
      week === undefined ||
      other === undefined
    ) {
      continue
    }
    const fourMore =
      entry.boostMonthUsd === null
        ? null
        : positiveNumber(entry.boostMonthUsd) ?? null
    result[tier] = {
      flash,
      fiveHours,
      week,
      fourMore: fourMore !== null && fourMore > other ? fourMore : null,
      other,
    }
  }
  return result
}

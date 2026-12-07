type Translate = (
  source: string,
  values?: Record<string, string | number>
) => string

/**
 * A Boost-model settlement multiplier as the discount visitors read.
 *
 * Chinese locales use "X 折" (the share you pay times ten: ×0.5 → 5 折, ×0.25 → 2.5 折,
 * ×0.1 → 1 折). Every other language uses percent off ("50% off", "75 % Rabatt", …).
 * Discounts are never written as fractions or multipliers.
 */
export function formatTierDiscount(
  multiplier: number,
  locale: string,
  t: Translate
): string {
  if (locale === 'zh-CN' || locale === 'zh-TW') {
    const zhe = Number((multiplier * 10).toFixed(2))
    return `${zhe} 折`
  }
  const off = Math.round((1 - multiplier) * 100)
  if (off === 50) return t('50% off')
  if (off === 75) return t('75% off')
  return t('{p0}% off', { p0: off })
}

/** Exact integer point count formatted for `locale` (e.g. `2,500,000`, `2.500.000`, `2\u202f500\u202f000`). */
export function formatExactPoints(points: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
    points
  )
}

/**
 * Compact point count formatted for `locale` (e.g. `500K` / `2.5M`, `500.000` / `2,5\u00a0Mio.`,
 * `50 万` / `250 万`). Shared by the homepage comparison table and the Cloud pricing page.
 */
export function formatCompactPoints(points: number, locale: string): string {
  // Italian and Dutch ICU compact formats leave thousands as `500K`; show the localized integer
  // instead so they stay consistent with German (`500.000`) and their own point labels.
  if (points < 1_000_000 && (locale === 'it' || locale === 'nl')) {
    return formatExactPoints(points, locale)
  }
  const formatted = new Intl.NumberFormat(locale, {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(points)
  if (locale === 'zh-CN' || locale === 'zh-TW') {
    return formatted.replace(/(\d)([万萬])/g, '$1 $2')
  }
  return formatted
}

/**
 * Compact point quantity with the word "points" in `locale`, handling Romance prepositions
 * after millions (`2,5 M de points`, `5 M de puntos`, `5 Mln di punti`, `5 mi de pontos`).
 */
export function formatCompactPointsWithUnit(
  points: number,
  locale: string,
  t: Translate
): string {
  const amount = formatCompactPoints(points, locale)
  if (points >= 1_000_000) {
    const translated = t('{p0} points (compact million)', { p0: amount })
    if (translated !== `${amount} points (compact million)`) return translated
  }
  return t('{p0} points', { p0: amount })
}

/** Compact monthly allowance phrase (`500K points / month`, `2,5 Mio. Punkte / Monat`, `每月 250 万积分`). */
export function formatCompactPointsPerMonth(
  points: number,
  locale: string,
  t: Translate
): string {
  return t('{p0} / month', {
    p0: formatCompactPointsWithUnit(points, locale, t),
  })
}

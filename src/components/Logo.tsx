import { useI18n } from '@/i18n/I18nProvider'

/**
 * The Enconvo mark on its own, white for the site's dark pages and cropped to its ink (173 by 185).
 * Beside the wordmark, use BrandLockup, which sets the two in the brand file's proportions.
 */
export function Logo(props) {
  const { t } = useI18n()

  return (
    <img
      src="/brand/enconvo-mark.webp"
      width={173}
      height={185}
      alt={t('Enconvo Logo')}
      {...props}
    />
  )
}

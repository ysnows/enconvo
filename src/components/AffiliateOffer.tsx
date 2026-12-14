import { I18nText } from '@/i18n/I18nText'
import { useI18n } from '@/i18n/I18nProvider'
import styles from '@/styles/Home.module.css'
import { offerTerms } from '@/lib/affiliate-offer'
import { useAffiliateOffer } from '@/lib/use-affiliate-offer'

export { useAffiliateOffer }

/**
 * For a visitor an Affiliate's link brought: the pricing section's note of the code their
 * Checkout gets applied, so the price they see at Checkout is no surprise.
 */
export function AffiliateOffer() {
  const { t } = useI18n()

  const offer = useAffiliateOffer()
  if (!offer) return null
  if (offer.kind === 'friend' && offer.percentOff) {
    return (
      <p className={styles.offerNote} role="status">
        {offer.referrerName ? (
          <I18nText
            source={
              '{p0} gave you {p1}% off your first Lifetime license or Plus, Pro or Max plan — applied automatically at checkout.'
            }
            values={{
              p0: <strong dir="auto">{offer.referrerName}</strong>,
              p1: offer.percentOff,
            }}
          />
        ) : (
          <I18nText
            source={
              'Friend discount −{p0}% is applied automatically at checkout on your first Lifetime license or Plus, Pro or Max plan.'
            }
            values={{ p0: offer.percentOff }}
          />
        )}
      </p>
    )
  }
  return (
    <p className={styles.offerNote} role="status">
      <I18nText
        source={'Code {p0} is applied for you at checkout: {p1}'}
        values={{ p0: <strong>{offer.code}</strong>, p1: t(offerTerms(offer)) }}
      />
    </p>
  )
}

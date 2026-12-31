import { Download } from 'lucide-react'

import { AppleLogoIcon } from '@/components/PlatformIcons'
import { ANDROID_APP_APK_URL } from '@/data/androidApp'
import { IPHONE_APP_TESTFLIGHT_URL } from '@/data/iphoneApp'
import { useI18n } from '@/i18n/I18nProvider'
import { trackEvent } from '@/lib/analytics'
import { reportCampaignDownload } from '@/lib/campaign-journey'
import { useVisitorOs } from '@/lib/visitor-os'
import { trackXDownload } from '@/lib/x-pixel'
import styles from '@/styles/Keyboard.module.css'

type Platform = 'ios' | 'android'
type Placement =
  | 'keyboard_hero'
  | 'keyboard_bar'
  | 'keyboard_sheet'
  | 'keyboard_setup'

function useStores(placement: Placement) {
  const { t } = useI18n()
  function link(platform: Platform) {
    const ios = platform === 'ios'
    return {
      // The APK, not Google Play: Play's listing can be many releases behind.
      href: ios ? IPHONE_APP_TESTFLIGHT_URL : ANDROID_APP_APK_URL,
      'aria-label': ios
        ? `iPhone · ${t('Join the TestFlight beta')}`
        : `Android · ${t('Download APK')}`,
      onClick() {
        trackEvent('download_click', {
          placement,
          platform,
          channel: ios ? 'testflight' : 'apk',
        })
        // The site's delegated campaign and X listeners match desktop downloads only.
        reportCampaignDownload()
        trackXDownload()
      },
    }
  }
  return { ios: link('ios'), android: link('android') }
}

export function Downloads({
  placement,
}: {
  placement: 'keyboard_hero' | 'keyboard_setup'
}) {
  const { t } = useI18n()
  const stores = useStores(placement)
  return (
    <div className={styles.downloads}>
      <a {...stores.ios}>
        <AppleLogoIcon className="h-6 w-6" />
        <span>
          <small>iPhone · {t('Beta')}</small>TestFlight
        </span>
      </a>
      <a {...stores.android}>
        <Download className="h-6 w-6" aria-hidden="true" />
        <span>
          <small>Android</small>
          {t('Download APK')}
        </span>
      </a>
    </div>
  )
}

export function BarDownloads() {
  const stores = useStores('keyboard_bar')
  return (
    <div className={styles.barDownloads}>
      <a {...stores.ios}>
        <AppleLogoIcon className="h-4 w-4" />
        iPhone
      </a>
      <a {...stores.android}>
        <Download className="h-4 w-4" aria-hidden="true" />
        Android
      </a>
    </div>
  )
}

/** The phone's bottom bar, with the store of the phone the page is open on. */
export function DownloadSheet({ shown }: { shown: boolean }) {
  const { t } = useI18n()
  const stores = useStores('keyboard_sheet')
  const os = useVisitorOs()
  const platform = os === 'ios' || os === 'android' ? os : null
  return (
    <div className={styles.sheet} data-shown={shown}>
      <p>
        <b>Enconvo Keyboard</b>
        {platform === 'ios' && <span>iPhone · {t('Beta')}</span>}
        {platform === 'android' && <span>Android</span>}
      </p>
      {platform !== 'android' && (
        <a {...stores.ios}>
          <AppleLogoIcon className="h-[18px] w-[18px]" />
          {platform ? t('Get it') : 'iPhone'}
        </a>
      )}
      {platform !== 'ios' && (
        <a {...stores.android}>
          <Download className="h-[18px] w-[18px]" aria-hidden="true" />
          {platform ? t('Get it') : 'Android'}
        </a>
      )}
    </div>
  )
}

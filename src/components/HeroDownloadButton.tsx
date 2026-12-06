import { useEffect, useState } from 'react'

import {
  AppleLogoIcon,
  LinuxLogoIcon,
  WindowsLogoIcon,
} from '@/components/PlatformIcons'
import { ANDROID_APP_SECTION_ID } from '@/data/androidApp'
import { IPHONE_APP_SECTION_ID } from '@/data/iphoneApp'
import { useI18n } from '@/i18n/I18nProvider'
import { localizePath } from '@/i18n/locale'
import { trackEvent } from '@/lib/analytics'
import { desktopDownloadUrl } from '@/lib/desktop-downloads'
import { useVisitorOs } from '@/lib/visitor-os'
import styles from '@/styles/Home.module.css'

export type MacArch = 'arm64' | 'x64'

const MAC_DOWNLOAD_URL: Record<MacArch, string> = {
  arm64: 'https://api.enconvo.com/app/download?arch=arm64&platform=darwin',
  x64: 'https://api.enconvo.com/app/download?arch=x64&platform=darwin',
}

/**
 * Which Mac the visitor is on. Chromium browsers report the CPU architecture
 * through User-Agent Client Hints; Firefox names the GPU, which tells an Apple
 * chip from Intel or AMD graphics. Safari reports neither, so it keeps the
 * Apple Silicon default, and the line under the button offers the Intel build.
 */
async function detectMacArch(): Promise<MacArch | null> {
  const nav = navigator as Navigator & {
    userAgentData?: {
      getHighEntropyValues?: (
        hints: string[]
      ) => Promise<{ architecture?: string }>
    }
  }
  // iPads also say "Macintosh"; they are the ones with a touch screen.
  const isMac =
    /Macintosh|Mac OS X/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) < 2
  if (!isMac) return null

  try {
    const hints = await nav.userAgentData?.getHighEntropyValues?.([
      'architecture',
    ])
    if (hints?.architecture === 'arm') return 'arm64'
    if (hints?.architecture === 'x86') return 'x64'
  } catch {}

  try {
    const gl = document.createElement('canvas').getContext('webgl')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    const renderer = info
      ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL))
      : ''
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    if (/Apple M\d/i.test(renderer)) return 'arm64'
    if (/Intel|AMD|Radeon/i.test(renderer)) return 'x64'
  } catch {}

  return null
}

/** The Mac build the hero button downloads: the detected chip, else Apple Silicon. */
export function useMacArch(): MacArch {
  const [detected, setDetected] = useState<MacArch | null>(null)
  useEffect(() => {
    let cancelled = false
    const run = () => {
      detectMacArch().then((arch) => {
        if (!cancelled) setDetected(arch)
      })
    }
    const idle = (window as any).requestIdleCallback as
      | ((cb: () => void) => number)
      | undefined
    const handle = idle ? idle(run) : window.setTimeout(run, 300)
    return () => {
      cancelled = true
      if (idle) (window as any).cancelIdleCallback?.(handle)
      else window.clearTimeout(handle)
    }
  }, [])
  return detected ?? 'arm64'
}

/**
 * The hero's one call to action. A click starts the visitor's own download: the Mac build for
 * their chip, or the Windows installer. Linux goes to its packages on the download page, a phone
 * to its app's section, and a system the page can't tell to the download page. Until React reads
 * the system after mount, the link is the download page, which is right for everyone.
 */
export function HeroDownloadButton({ arch }: { arch: MacArch }) {
  const { t, locale } = useI18n()
  const os = useVisitorOs()

  let href = localizePath('/download', locale)
  let track = () =>
    trackEvent('platform_link_click', { platform: 'all', placement: 'hero' })
  if (os === 'mac') {
    href = MAC_DOWNLOAD_URL[arch]
    track = () => trackEvent('download_click', { arch, placement: 'hero' })
  } else if (os === 'windows') {
    href = desktopDownloadUrl('windows')
    track = () =>
      trackEvent('download_click', {
        platform: 'windows',
        channel: 'exe',
        placement: 'hero',
      })
  } else if (os === 'linux') {
    href = localizePath('/download#linux', locale)
    track = () =>
      trackEvent('platform_link_click', { platform: 'linux', placement: 'hero' })
  } else if (os === 'ios' || os === 'android') {
    href = `#${os === 'ios' ? IPHONE_APP_SECTION_ID : ANDROID_APP_SECTION_ID}`
    const platform = os
    track = () => trackEvent('mobile_app_click', { platform, placement: 'hero' })
  }

  return (
    <a
      href={href}
      onClick={track}
      className={`${styles.downloadButton} inline-flex items-center justify-center bg-white font-semibold text-canvas hover:bg-content`}
    >
      {/* Every platform's label is in the HTML; Home.module.css shows the visitor's (html[data-os]). */}
      <span className={styles.downloadLabel} data-for="any">
        <span>{t('Get started for free')}</span>
      </span>
      <span className={styles.downloadLabel} data-for="mac">
        <AppleLogoIcon className="h-[18px] w-[18px]" />
        <span>{t('Get started for free')}</span>
      </span>
      <span className={styles.downloadLabel} data-for="windows">
        <WindowsLogoIcon className="h-4 w-4" />
        <span>{t('Get started for free')}</span>
        <span className={styles.downloadBeta}>{t('Beta')}</span>
      </span>
      <span className={styles.downloadLabel} data-for="linux">
        <LinuxLogoIcon className="h-[18px] w-[18px]" />
        <span>{t('Get started for free')}</span>
        <span className={styles.downloadBeta}>{t('Beta')}</span>
      </span>
    </a>
  )
}

/**
 * The Mac line under the button: which chip the button downloads, and the other chip's build.
 * Safari can't tell an Intel Mac, so its visitors read "Apple Silicon" and find the Intel build here.
 */
export function MacRequirement({ arch }: { arch: MacArch }) {
  const { t } = useI18n()
  const other: MacArch = arch === 'arm64' ? 'x64' : 'arm64'
  return (
    <>
      {t('macOS 14 or later')}
      {' · '}
      {arch === 'arm64' ? t('Apple Silicon') : t('Intel')}
      {' · '}
      <a
        href={MAC_DOWNLOAD_URL[other]}
        onClick={() =>
          trackEvent('download_click', { arch: other, placement: 'hero' })
        }
        className={styles.platformsAltLink}
      >
        {other === 'x64'
          ? t('Get the Intel version')
          : t('Get the Apple Silicon version')}
      </a>
    </>
  )
}

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import { Menu } from '@headlessui/react'
import { ChevronDownIcon } from '@heroicons/react/24/outline'

import {
  AppleLogoIcon,
  LinuxLogoIcon,
  WindowsLogoIcon,
} from '@/components/PlatformIcons'
import { MOBILE_APP_SECTION_ID } from '@/data/iphoneApp'
import { useI18n } from '@/i18n/I18nProvider'
import { localizePath } from '@/i18n/locale'
import { trackEvent } from '@/lib/analytics'
import {
  desktopDownloadUrl,
  LINUX_GUIDE_URL,
  useBetaVersion,
  WINDOWS_GUIDE_URL,
  type BetaPlatform,
} from '@/lib/desktop-downloads'
import { readVisitorOs, type VisitorOs } from '@/lib/visitor-os'
import styles from '@/styles/Home.module.css'

type MacArch = 'arm64' | 'x64'

const MAC_DOWNLOAD_URL: Record<MacArch, string> = {
  arm64: 'https://api.enconvo.com/app/download?arch=arm64&platform=darwin',
  x64: 'https://api.enconvo.com/app/download?arch=x64&platform=darwin',
}

/**
 * Which Mac the visitor is on. Chromium browsers report the CPU architecture
 * through User-Agent Client Hints; Firefox names the GPU, which tells an Apple
 * chip from Intel or AMD graphics. Safari reports neither, so it keeps the
 * Apple Silicon default without claiming to have detected it.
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

function useMacArch() {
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
  return { arch: detected ?? ('arm64' as MacArch), detected: detected !== null }
}

function DownloadGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" />
    </svg>
  )
}

function PhoneGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M11 18h2" />
    </svg>
  )
}

function ShieldGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M12 3l7 3v6c0 4.2-3 7.6-7 9-4-1.4-7-4.8-7-9V6z" />
    </svg>
  )
}

function ChevronGlyph() {
  return (
    <svg
      className="h-3.5 w-3.5 text-content-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

/** The visitor's system, read after mount; the menu only shows on a click. */
function useVisitorOs() {
  const [os, setOs] = useState<VisitorOs | null>(null)
  useEffect(() => setOs(readVisitorOs()), [])
  return os
}

type Lead = 'mac' | BetaPlatform
type OtherRow = 'mac' | BetaPlatform | 'phones'

/** What the menu lists under Also on, after the visitor's own app. */
const OTHER_ROWS: Record<Lead, OtherRow[]> = {
  mac: ['windows', 'linux'],
  windows: ['mac', 'linux', 'phones'],
  linux: ['mac', 'windows', 'phones'],
}

function BetaTag() {
  const { t } = useI18n()
  return (
    <span className="rounded-[5px] border border-hairline px-1.5 text-[11px] font-semibold uppercase leading-4 tracking-[0.1em] text-content-muted">
      {t('Beta')}
    </span>
  )
}

const cardClass =
  'flex flex-col gap-4 rounded-[10px] border border-hairline bg-surface-card p-4'
const iconBox =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-hairline-strong bg-canvas'
const titleClass = 'text-[17px] font-semibold leading-[22px] text-content'
const metaRow =
  'flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs leading-4 text-content-muted'
const metaDot = 'h-[3px] w-[3px] rounded-full bg-content-ash'
const metaLink = (active: boolean) =>
  `${
    active ? 'text-content' : 'text-content-body'
  } underline decoration-white/25 underline-offset-[3px]`
const primaryLink = (active: boolean) =>
  `${
    active ? 'bg-content' : 'bg-white'
  } flex h-[46px] items-center justify-center gap-2.5 rounded-lg text-[15px] font-semibold text-canvas transition-colors`

function DetectedChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-5 w-fit items-center gap-1.5 rounded-md bg-signal-green/10 px-2 text-xs font-medium text-signal-green">
      <span className="h-1.5 w-1.5 rounded-full bg-signal-green" />
      {children}
    </span>
  )
}

export function HeroDownloadMenu({ macVersion }: { macVersion?: string }) {
  const { t, locale } = useI18n()
  const os = useVisitorOs()
  const lead: Lead = os === 'windows' || os === 'linux' ? os : 'mac'
  const { arch, detected } = useMacArch()
  const betaVersion = useBetaVersion(lead === 'mac' ? null : lead)
  const [pc64, setPc64] = useState(false)
  useEffect(() => {
    setPc64(/Win64|x64|WOW64|x86_64|amd64/i.test(navigator.userAgent))
  }, [])
  const other: MacArch = arch === 'arm64' ? 'x64' : 'arm64'
  const chipName = (a: MacArch) =>
    a === 'arm64' ? t('Apple Silicon') : t('Intel')

  const trackMac = (a: MacArch) =>
    trackEvent('download_click', { arch: a, placement: 'hero' })
  const trackBeta = (platform: BetaPlatform, channel: string) =>
    trackEvent('download_click', { platform, channel, placement: 'hero' })

  const rows: Record<
    OtherRow,
    {
      href: string
      icon: ReactNode
      title: string
      beta: boolean
      detail: string
      onClick: () => void
    }
  > = {
    mac: {
      href: localizePath('/download#mac', locale),
      icon: <AppleLogoIcon className="h-4 w-4" />,
      title: 'macOS',
      beta: false,
      detail: t('macOS 14 or later · Apple Silicon & Intel'),
      onClick: () =>
        trackEvent('platform_link_click', {
          platform: 'mac',
          placement: 'hero_menu',
        }),
    },
    windows: {
      href: localizePath('/download#windows', locale),
      icon: <WindowsLogoIcon className="h-[15px] w-[15px]" />,
      title: 'Windows',
      beta: true,
      detail: t('Windows 10 & 11 · 64-bit'),
      onClick: () =>
        trackEvent('platform_link_click', {
          platform: 'windows',
          placement: 'hero_menu',
        }),
    },
    linux: {
      href: localizePath('/download#linux', locale),
      icon: <LinuxLogoIcon className="h-4 w-4" />,
      title: 'Linux',
      beta: true,
      detail: '.deb · .rpm · .tar.gz · 64-bit',
      onClick: () =>
        trackEvent('platform_link_click', {
          platform: 'linux',
          placement: 'hero_menu',
        }),
    },
    phones: {
      href: localizePath(`#${MOBILE_APP_SECTION_ID}`, locale),
      icon: <PhoneGlyph className="h-[15px] w-[15px]" />,
      title: t('iPhone & Android'),
      beta: false,
      detail: t('Pair with your computer, reach its chats anywhere'),
      onClick: () => trackEvent('mobile_app_click', { placement: 'hero_menu' }),
    },
  }

  return (
    <Menu as="div" className="relative">
      <Menu.Button
        className={`${styles.downloadButton} group inline-flex items-center justify-center bg-white font-semibold text-canvas hover:bg-content`}
      >
        {/* Every platform's label is in the HTML; Home.module.css shows the visitor's (html[data-os]). */}
        <span className={styles.downloadLabel} data-for="any">
          <svg
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"
            />
          </svg>
          <span>{t('Download')}</span>
        </span>
        <span className={styles.downloadLabel} data-for="mac">
          <AppleLogoIcon className="h-[18px] w-[18px]" />
          <span>{t('Download for Mac')}</span>
        </span>
        <span className={styles.downloadLabel} data-for="windows">
          <WindowsLogoIcon className="h-4 w-4" />
          <span>{t('Download for Windows')}</span>
          <span className={styles.downloadBeta}>{t('Beta')}</span>
        </span>
        <span className={styles.downloadLabel} data-for="linux">
          <LinuxLogoIcon className="h-[18px] w-[18px]" />
          <span>{t('Download for Linux')}</span>
          <span className={styles.downloadBeta}>{t('Beta')}</span>
        </span>
        <ChevronDownIcon className="ml-2 h-4 w-4" />
      </Menu.Button>

      <Menu.Items
        className={`${styles.downloadMenu} absolute top-full z-50 mt-2 flex flex-col gap-1 bg-surface-elevated p-2 text-start shadow-2xl ring-1 ring-hairline-strong focus:outline-none`}
      >
        {lead === 'mac' ? (
          <>
            <div className={cardClass}>
              <div className="flex items-center gap-3.5">
                <div className={iconBox}>
                  <AppleLogoIcon className="h-6 w-6 text-content" />
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className={titleClass}>{t('Enconvo for Mac')}</span>
                  {detected ? (
                    <DetectedChip>
                      {t('Your Mac · {chip}', { chip: chipName(arch) })}
                    </DetectedChip>
                  ) : (
                    <span className="text-[13px] leading-[18px] text-content-muted">
                      {t('Apple Silicon · M1 and later')}
                    </span>
                  )}
                </div>
              </div>

              <Menu.Item>
                {({ active }) => (
                  <a
                    href={MAC_DOWNLOAD_URL[arch]}
                    onClick={() => trackMac(arch)}
                    target="_blank"
                    rel="noreferrer"
                    className={primaryLink(active)}
                  >
                    <DownloadGlyph className="h-[18px] w-[18px]" />
                    <span>
                      {arch === 'arm64'
                        ? t('Download for Apple Silicon')
                        : t('Download for Intel')}
                    </span>
                  </a>
                )}
              </Menu.Item>

              <div className={metaRow}>
                {macVersion ? (
                  <>
                    <span>v{macVersion}</span>
                    <span className={metaDot} />
                  </>
                ) : null}
                <span>{t('macOS 14 or later')}</span>
                <span className={metaDot} />
                <Menu.Item>
                  {({ active }) => (
                    <Link
                      href={localizePath('/changelog', locale)}
                      prefetch={false}
                      className={metaLink(active)}
                    >
                      {t('What’s new')}
                    </Link>
                  )}
                </Menu.Item>
              </div>
            </div>

            <Menu.Item>
              {({ active }) => (
                <a
                  href={MAC_DOWNLOAD_URL[other]}
                  onClick={() => trackMac(other)}
                  target="_blank"
                  rel="noreferrer"
                  className={`${
                    active ? 'bg-white/[0.06]' : ''
                  } flex min-h-[44px] items-center gap-3 rounded-[10px] px-4 py-2 text-sm text-content-body transition-colors`}
                >
                  <span className="flex-1">
                    {other === 'x64'
                      ? t('On an Intel Mac?')
                      : t('On an Apple Silicon Mac?')}{' '}
                    <span className="font-medium text-content">
                      {other === 'x64'
                        ? t('Get the Intel version')
                        : t('Get the Apple Silicon version')}
                    </span>
                  </span>
                  <DownloadGlyph className="h-4 w-4 shrink-0" />
                </a>
              )}
            </Menu.Item>
          </>
        ) : lead === 'windows' ? (
          <>
            <div className={cardClass}>
              <div className="flex items-center gap-3.5">
                <div className={iconBox}>
                  <WindowsLogoIcon className="h-[22px] w-[22px] text-content" />
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={titleClass}>
                      {t('Enconvo for Windows')}
                    </span>
                    <BetaTag />
                  </span>
                  {pc64 ? (
                    <DetectedChip>{t('Your PC · 64-bit')}</DetectedChip>
                  ) : (
                    <span className="text-[13px] leading-[18px] text-content-muted">
                      {t('Windows 10 (2004) or later')}
                    </span>
                  )}
                </div>
              </div>

              <Menu.Item>
                {({ active }) => (
                  <a
                    href={desktopDownloadUrl('windows')}
                    onClick={() => trackBeta('windows', 'exe')}
                    className={primaryLink(active)}
                  >
                    <DownloadGlyph className="h-[18px] w-[18px]" />
                    <span>{t('Download for Windows')}</span>
                  </a>
                )}
              </Menu.Item>

              <div className={metaRow}>
                {betaVersion ? (
                  <>
                    <span>v{betaVersion}</span>
                    <span className={metaDot} />
                  </>
                ) : null}
                <span>{t('Windows 10 (2004) or later')}</span>
                <span className={metaDot} />
                <Menu.Item>
                  {({ active }) => (
                    <a
                      href={WINDOWS_GUIDE_URL}
                      target="_blank"
                      rel="noreferrer"
                      className={metaLink(active)}
                    >
                      {t('Install guide')}
                    </a>
                  )}
                </Menu.Item>
              </div>
            </div>

            <div className="flex min-h-[40px] items-center gap-2.5 px-4 py-1 text-[13px] leading-[18px] text-content-muted">
              <ShieldGlyph className="h-4 w-4 shrink-0" />
              <span>
                {t(
                  'If SmartScreen warns you, choose More info, then Run anyway.'
                )}
              </span>
            </div>
          </>
        ) : (
          <div className={cardClass}>
            <div className="flex items-center gap-3.5">
              <div className={iconBox}>
                <LinuxLogoIcon className="h-6 w-6 text-content" />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={titleClass}>{t('Enconvo for Linux')}</span>
                  <BetaTag />
                </span>
                <span className="text-[13px] leading-[18px] text-content-muted">
                  {t('Ubuntu 22.04, Debian 12, RHEL 9 or newer')}
                </span>
              </div>
            </div>

            <Menu.Item>
              {({ active }) => (
                <a
                  href={desktopDownloadUrl('linux', 'deb')}
                  onClick={() => trackBeta('linux', 'deb')}
                  className={primaryLink(active)}
                >
                  <DownloadGlyph className="h-[18px] w-[18px]" />
                  <span>{t('Debian, Ubuntu (.deb)')}</span>
                </a>
              )}
            </Menu.Item>

            <div className={metaRow}>
              {betaVersion ? (
                <>
                  <span>v{betaVersion}</span>
                  <span className={metaDot} />
                </>
              ) : null}
              <Menu.Item>
                {({ active }) => (
                  <a
                    href={desktopDownloadUrl('linux', 'rpm')}
                    onClick={() => trackBeta('linux', 'rpm')}
                    className={metaLink(active)}
                  >
                    {t('Fedora, RHEL (.rpm)')}
                  </a>
                )}
              </Menu.Item>
              <span className={metaDot} />
              <Menu.Item>
                {({ active }) => (
                  <a
                    href={desktopDownloadUrl('linux', 'tar.gz')}
                    onClick={() => trackBeta('linux', 'tar_gz')}
                    className={metaLink(active)}
                  >
                    {t('Portable (.tar.gz)')}
                  </a>
                )}
              </Menu.Item>
              <span className={metaDot} />
              <Menu.Item>
                {({ active }) => (
                  <a
                    href={LINUX_GUIDE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className={metaLink(active)}
                  >
                    {t('Install guide')}
                  </a>
                )}
              </Menu.Item>
            </div>
          </div>
        )}

        <div className="mx-3 my-0.5 h-px bg-hairline" />

        <div className="px-4 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-content-muted">
          {t('Also on')}
        </div>

        {OTHER_ROWS[lead].map((key) => {
          const row = rows[key]
          return (
            <Menu.Item key={key}>
              {({ active }) => (
                <Link
                  href={row.href}
                  onClick={row.onClick}
                  prefetch={false}
                  className={`${
                    active ? 'bg-white/[0.06]' : ''
                  } flex min-h-[52px] items-center gap-3 rounded-[10px] px-3 py-1.5 transition-colors`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-hairline text-content">
                    {row.icon}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-2 text-sm font-semibold text-content">
                      {row.title}
                      {row.beta ? <BetaTag /> : null}
                    </span>
                    <span className="text-xs leading-4 text-content-muted">
                      {row.detail}
                    </span>
                  </span>
                  <ChevronGlyph />
                </Link>
              )}
            </Menu.Item>
          )
        })}
      </Menu.Items>
    </Menu>
  )
}

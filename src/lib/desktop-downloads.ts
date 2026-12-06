import { useEffect, useState } from 'react'

// The Windows and Linux Beta downloads, shared by the home page's download button and the
// /download page. The links go through /api/desktop-download, which reads the Beta update
// feed, so they always fetch the newest Beta.

export type BetaPlatform = 'windows' | 'linux'

export const WINDOWS_GUIDE_URL =
  'https://docs.enconvo.ai/getting-started/windows'
export const LINUX_GUIDE_URL = 'https://docs.enconvo.ai/getting-started/linux'

export const desktopDownloadUrl = (platform: BetaPlatform, format?: string) =>
  `/api/desktop-download?platform=${platform}${
    format ? `&format=${format}` : ''
  }`

/** The newest Beta's version, "2.5.14-beta-4" shown as "2.5.14 Beta 4"; null until read, or for no platform. */
export function useBetaVersion(platform: BetaPlatform | null) {
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => {
    if (!platform) return
    let live = true
    fetch(`${desktopDownloadUrl(platform)}&info=1`)
      .then((response) => (response.ok ? response.json() : null))
      .then((info) => {
        if (live && info?.version) {
          setVersion(String(info.version).replace(/-beta-(\d+)$/, ' Beta $1'))
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [platform])
  return version
}

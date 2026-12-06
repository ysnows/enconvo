import { useCallback, useRef, useState } from 'react'
import clsx from 'clsx'

import { useI18n } from '@/i18n/I18nProvider'
import type { Entry } from '@/lib/changelog/entries'

export type ArchiveState = 'idle' | 'loading' | 'ready' | 'error'

/** One of the changelog's archive files, fetched the first time the page needs it. */
export function useArchive(url: string) {
  const [state, setState] = useState<{
    status: ArchiveState
    entries: Entry[] | null
  }>({ status: 'idle', entries: null })
  const requestRef = useRef<Promise<void> | null>(null)

  const load = useCallback(() => {
    if (requestRef.current) {
      return
    }

    setState({ status: 'loading', entries: null })
    requestRef.current = fetch(url)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
        return response.json() as Promise<Entry[]>
      })
      .then((entries) => setState({ status: 'ready', entries }))
      .catch((error) => {
        console.warn('[changelog] archive failed to load', url, error)
        requestRef.current = null
        setState({ status: 'error', entries: null })
      })
  }, [url])

  return { ...state, load }
}

/** Where release notes are still on their way, or failed to come: says so, with a retry. */
export function ArchiveStatus({
  status,
  onRetry,
  className,
}: {
  status: ArchiveState
  onRetry: () => void
  className?: string
}) {
  const { t } = useI18n()

  if (status === 'error') {
    return (
      <p className={clsx('text-[14px] text-content-muted', className)}>
        {t(
          'Couldn’t load the release notes. Check your connection and try again.'
        )}{' '}
        <button
          type="button"
          onClick={onRetry}
          className="text-signal-blue underline-offset-[3px] hover:underline"
        >
          {t('Try again')}
        </button>
      </p>
    )
  }

  return (
    <p className={clsx('text-[14px] text-content-ash', className)}>
      {t('Loading release notes…')}
    </p>
  )
}

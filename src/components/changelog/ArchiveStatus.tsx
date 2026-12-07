import { useCallback, useRef, useState } from 'react'
import clsx from 'clsx'

import { useI18n } from '@/i18n/I18nProvider'
import type { Entry } from '@/lib/changelog/entries'

export type ArchiveState = 'idle' | 'loading' | 'ready' | 'error'

// Names the newest archive files (src/lib/changelog/source.ts writes it with them, unhashed).
const ARCHIVE_INDEX = '/changelog-archive.json'

async function fetchEntries(url: string) {
  const response = await fetch(url)
  if (!response.ok) {
    throw Object.assign(new Error(`HTTP ${response.status}`), {
      status: response.status,
    })
  }
  return (await response.json()) as Entry[]
}

/**
 * One of the changelog's archive files, fetched the first time the page needs it. A page left open
 * across a deploy still names the old file, which the deploy removed: on a 404 it asks the archive
 * index for the current file and fetches that instead.
 */
export function useArchive(url: string, kind: 'stable' | 'betas') {
  const [state, setState] = useState<{
    status: ArchiveState
    entries: Entry[] | null
  }>({ status: 'idle', entries: null })
  const requestRef = useRef<Promise<void> | null>(null)
  const urlRef = useRef(url)

  const load = useCallback(() => {
    if (requestRef.current) {
      return
    }

    setState({ status: 'loading', entries: null })
    requestRef.current = fetchEntries(urlRef.current)
      .catch(async (error) => {
        if (error?.status !== 404) {
          throw error
        }
        const index = await fetch(ARCHIVE_INDEX, { cache: 'no-store' }).then(
          (response) => (response.ok ? response.json() : null)
        )
        const current = index?.[kind]
        if (typeof current !== 'string' || current === urlRef.current) {
          throw error
        }
        urlRef.current = current
        return fetchEntries(current)
      })
      .then((entries) => setState({ status: 'ready', entries }))
      .catch((error) => {
        console.warn(
          '[changelog] archive failed to load',
          urlRef.current,
          error
        )
        requestRef.current = null
        setState({ status: 'error', entries: null })
      })
  }, [kind])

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

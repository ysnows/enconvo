// Build-time only: reads the release notes and writes the changelog's archive files. Import it
// from getStaticProps and getStaticPaths alone, so it stays out of the browser bundle.
import { createHash } from 'crypto'
import fs from 'fs/promises'
import path from 'path'

import {
  buildEntries,
  parseBetaRelease,
  parseChangelog,
  type BetaIndexEntry,
  type BetaRelease,
  type ChangelogData,
  type Entry,
} from './entries'

// The release notes committed with the site, and nothing outside it: a checkout of the docs next to
// this one (the parent repository's mintlify-docs) may hold notes not yet published, and would make a
// local build differ from CI's at the same commit.
async function readChangelogSource() {
  try {
    return await fs.readFile(
      path.join(process.cwd(), 'src', 'data', 'changelog.mdx'),
      'utf8'
    )
  } catch {
    return ''
  }
}

async function readBetaReleases(): Promise<BetaRelease[]> {
  const betaDir = path.join(process.cwd(), 'src', 'data', 'beta')

  let index: BetaIndexEntry[]
  try {
    index = JSON.parse(
      await fs.readFile(path.join(betaDir, 'index.json'), 'utf8')
    )
  } catch {
    return []
  }

  const betas: BetaRelease[] = []
  for (const entry of index) {
    try {
      const source = await fs.readFile(path.join(betaDir, entry.file), 'utf8')
      const parsed = parseBetaRelease(source, entry)
      if (parsed) {
        betas.push(parsed)
      }
    } catch {
      continue
    }
  }

  return betas
}

let loaded: Promise<ChangelogData> | null = null

/** Every release and beta build, parsed once per build worker. */
export function loadChangelog() {
  loaded ??= (async () => {
    const [source, betas] = await Promise.all([
      readChangelogSource(),
      readBetaReleases(),
    ])
    return buildEntries(parseChangelog(source), betas)
  })()
  return loaded
}

export interface ArchiveFiles {
  stable: string
  betas: string
}

// Served from public/, so the files go out as static assets. Their names carry a hash of what
// they hold, so a browser or cache may keep one for good (see the report for _headers).
const ARCHIVE_DIR = path.join(process.cwd(), 'public', 'changelog-data')
const ARCHIVE_URL = '/changelog-data'
const ARCHIVE_NAME = /^(stable|betas)-[0-9a-f]{12}\.json$/
const ARCHIVE_INDEX = path.join(
  process.cwd(),
  'public',
  'changelog-archive.json'
)

async function writeArchive(name: string, entries: Entry[]) {
  const body = JSON.stringify(entries)
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 12)
  const file = `${name}-${hash}.json`
  const target = path.join(ARCHIVE_DIR, file)
  try {
    await fs.access(target)
  } catch {
    // Build workers render the page's locales in parallel: each writes a copy of its own and
    // renames it into place, so no worker ever reads a half-written file.
    const temporary = `${target}.${process.pid}-${Math.random()
      .toString(36)
      .slice(2)}`
    await fs.writeFile(temporary, body)
    await fs.rename(temporary, target)
  }

  return file
}

let archived: Promise<ArchiveFiles> | null = null

/**
 * Writes every stable release and every beta build to public/changelog-data/ and answers their
 * addresses. The page fetches them when a visitor searches, opens the beta channel, asks for
 * older releases or follows a link to one that the first render leaves out.
 */
export function writeChangelogArchive() {
  archived ??= (async () => {
    const data = await loadChangelog()
    await fs.mkdir(ARCHIVE_DIR, { recursive: true })
    const [stable, betas] = await Promise.all([
      writeArchive('stable', data.stable),
      writeArchive('betas', data.builds),
    ])

    // Files of earlier builds of this checkout would otherwise ship too.
    for (const file of await fs.readdir(ARCHIVE_DIR)) {
      if (ARCHIVE_NAME.test(file) && file !== stable && file !== betas) {
        await fs.rm(path.join(ARCHIVE_DIR, file), { force: true })
      }
    }

    const files = {
      stable: `${ARCHIVE_URL}/${stable}`,
      betas: `${ARCHIVE_URL}/${betas}`,
    }
    // An unhashed index of the newest files, for a page left open across a deploy: the files it
    // names are gone, so it asks here for the current ones (components/changelog/ArchiveStatus).
    const temporary = `${ARCHIVE_INDEX}.${process.pid}-${Math.random()
      .toString(36)
      .slice(2)}`
    await fs.writeFile(temporary, JSON.stringify(files))
    await fs.rename(temporary, ARCHIVE_INDEX)

    return files
  })()
  return archived
}

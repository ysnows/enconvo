// The changelog's entries: parsed from the release notes at build time (source.ts), rendered by
// /changelog and /changelog/[slug], and searched in the browser. Nothing here touches the file
// system, so the pages' browser code can share it.

export interface ReleaseSection {
  title: string
  lede: string
  items: string[]
}

export interface ReleaseVideo {
  id: string
  title: string
}

export interface Release {
  version: string
  date: string
  dateLabel: string
  shortDateLabel: string
  slug: string
  intro: string
  video: ReleaseVideo | null
  sections: ReleaseSection[]
  highlights: string[]
  itemCount: number
}

export interface BetaRelease extends Release {
  targetVersion: string
  betaNumber: number
}

export interface Entry {
  kind: 'stable' | 'beta'
  id: string
  version: string
  build: number
  title: string
  label: string
  date: string
  dateLabel: string
  shortDateLabel: string
  intro: string
  video: ReleaseVideo | null
  highlights: string[]
  sections: ReleaseSection[]
  count: number
  highlightCount: number
  headline: string
  summary: string
  latest: boolean
  // Set on the newest build of a version that has no stable release yet.
  groupId: string | null
  buildCount: number
  // Set when the page ships the entry without its notes; the archive has them.
  partial?: boolean
}

export interface ChangelogData {
  stable: Entry[]
  builds: Entry[]
  heads: Entry[]
}

export function plainText(value: string) {
  return value.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '')
}

export function formatDate(
  date: string,
  month: 'long' | 'short' = 'long',
  locale = 'en'
) {
  return new Intl.DateTimeFormat(locale, {
    month,
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

export function slugForVersion(version: string) {
  return `v-${version}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function cleanHeading(value: string) {
  return value.replace(/🚀/g, '').replace(/\s+/g, ' ').trim()
}

function isProseLine(trimmed: string) {
  if (!trimmed) {
    return false
  }

  return !/^(#|<|!|\||>|-{3,}|import\s)/.test(trimmed)
}

export function parseChangelog(source: string): Release[] {
  const releases: Release[] = []
  let current: {
    version: string
    date: string
    introLines: string[]
    video: ReleaseVideo | null
    sections: ReleaseSection[]
    highlights: string[]
  } | null = null
  let currentSection: ReleaseSection | null = null
  let inHighlights = false
  let lastItems: string[] | null = null
  let inCodeBlock = false

  function pushCurrent() {
    if (!current) {
      return
    }

    const sections = current.sections.filter((section) => section.items.length)
    if (!sections.length && !current.highlights.length) {
      current = null
      currentSection = null
      return
    }

    const itemCount = sections.reduce(
      (total, section) => total + section.items.length,
      0
    )

    releases.push({
      version: current.version,
      date: current.date,
      dateLabel: formatDate(current.date),
      shortDateLabel: formatDate(current.date, 'short'),
      slug: slugForVersion(current.version),
      intro: current.introLines.join(' ').replace(/\s+/g, ' ').trim(),
      video: current.video,
      sections,
      highlights: current.highlights,
      itemCount,
    })

    current = null
    currentSection = null
  }

  function startRelease(version: string, date: string) {
    pushCurrent()
    current = {
      version,
      date,
      introLines: [],
      video: null,
      sections: [],
      highlights: [],
    }
    currentSection = null
    inHighlights = false
    lastItems = null
  }

  for (const rawLine of source.split('\n')) {
    const line = rawLine.trimEnd()
    const trimmed = line.trim()

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock
      lastItems = null
      continue
    }

    if (inCodeBlock) {
      continue
    }

    const fullReleaseMatch = line.match(
      /^#\s+Enconvo\s+([^\s]+)\s+Changelog\s+\((\d{4}-\d{2}-\d{2})\)/i
    )
    const shortReleaseMatch = line.match(
      /^##\s+([0-9][\w.-]*)\s+\((\d{4}-\d{2}-\d{2})\)/
    )

    if (fullReleaseMatch || shortReleaseMatch) {
      const match = fullReleaseMatch || shortReleaseMatch
      startRelease(match![1], match![2])
      continue
    }

    const videoMatch = trimmed.match(
      /^<YouTubePlayer\s+videoId="([a-zA-Z0-9_-]{11})"\s+title="([^"]+)"\s*\/>$/
    )
    if (current && videoMatch) {
      current.video = { id: videoMatch[1], title: videoMatch[2] }
      lastItems = null
      continue
    }

    const sectionMatch = line.match(/^#{2,4}\s+(.+)$/)
    if (current && sectionMatch) {
      const title = cleanHeading(sectionMatch[1])
      lastItems = null

      if (/^highlights$/i.test(title)) {
        inHighlights = true
        currentSection = null
      } else {
        inHighlights = false
        currentSection = {
          title,
          lede: '',
          items: [],
        }
        current.sections.push(currentSection)
      }
      continue
    }

    const itemMatch = line.match(/^\s*-\s+(.+)$/)
    if (current && itemMatch) {
      const item = cleanHeading(itemMatch[1])

      if (inHighlights) {
        current.highlights.push(item)
        lastItems = current.highlights
        continue
      }

      if (!currentSection) {
        currentSection = {
          title: 'Updates',
          lede: '',
          items: [],
        }
        current.sections.push(currentSection)
      }

      currentSection.items.push(item)
      lastItems = currentSection.items
      continue
    }

    // Wrapped bullet: an indented plain line continues the previous item.
    const continuationMatch = rawLine.match(/^\s{2,}(\S.*)$/)
    if (current && lastItems?.length && continuationMatch) {
      lastItems[lastItems.length - 1] += ` ${cleanHeading(
        continuationMatch[1]
      )}`
      continue
    }

    if (!trimmed) {
      lastItems = null
      continue
    }

    if (current && isProseLine(trimmed)) {
      if (!currentSection && !inHighlights) {
        current.introLines.push(trimmed)
      } else if (currentSection && !currentSection.items.length) {
        currentSection.lede = currentSection.lede
          ? `${currentSection.lede} ${trimmed}`
          : trimmed
      }
    }
  }

  pushCurrent()

  return releases
}

export interface BetaIndexEntry {
  version: string
  beta: number
  file: string
  date: string
}

export function parseBetaRelease(
  source: string,
  entry: BetaIndexEntry
): BetaRelease | null {
  const body = source
    .replace(/^#\s+[^\n]*\r?\n/, '')
    .split('\n')
    // Working beta files may carry in-progress percentage prefixes; the
    // published notes never show them (same rule as the Sparkle pipeline).
    .map((line) => line.replace(/^(\s*[-*]\s+)\[[0-9]+%\]\s+/, '$1'))
    .join('\n')

  const synthetic = `# Enconvo ${entry.version}-beta.${entry.beta} Changelog (${entry.date})\n\n${body}`
  const parsed = parseChangelog(synthetic)[0]
  if (!parsed) {
    return null
  }

  return {
    ...parsed,
    targetVersion: entry.version,
    betaNumber: entry.beta,
  }
}

// Section titles too generic to stand in as a release headline.
const GENERIC_SECTION =
  /^(new features?|features|improvements?|optimi[sz]ations?|optimi[sz]ed features?|bug ?fixes|fixes|others?|changes|enhancements?)$/i

function clip(value: string, max: number) {
  if (value.length <= max) {
    return value
  }

  return `${value.slice(0, max - 1).replace(/\s+\S*$/, '')}…`
}

export function compareVersions(a: string, b: string) {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] || 0) - (y[i] || 0)
    if (diff) {
      return diff
    }
  }

  return 0
}

function boldLead(value: string) {
  const match = value.match(/^\*\*(.+?)\*\*/)
  return match ? match[1].replace(/[:：]\s*$/, '') : null
}

function headlineFor(release: Release, fallback: string) {
  const lead = release.highlights.length
    ? boldLead(release.highlights[0])
    : null
  if (lead) {
    return lead
  }

  for (const section of release.sections) {
    for (const item of section.items) {
      const itemLead = boldLead(item)
      if (itemLead) {
        return itemLead
      }
    }
  }

  const named = release.sections.find(
    (section) => !GENERIC_SECTION.test(section.title.trim())
  )
  if (named) {
    return plainText(named.title)
  }

  const first = release.sections[0]?.items[0]
  return first ? clip(plainText(first), 84) : fallback
}

function summaryFor(release: Release, headline: string) {
  if (release.highlights.length > 1) {
    const rest = release.highlights
      .slice(1)
      .map((highlight) => boldLead(highlight) || plainText(highlight))
    return (
      rest.slice(0, 2).join(' · ') +
      (rest.length > 2 ? ` · +${rest.length - 2} more` : '')
    )
  }

  return release.sections
    .flatMap((section) => section.items)
    .map(plainText)
    .filter((item) => !item.startsWith(headline))
    .slice(0, 3)
    .map((item) => clip(item, 90))
    .join(' · ')
}

export function buildEntries(
  releases: Release[],
  betas: BetaRelease[]
): ChangelogData {
  function toEntry(
    release: Release,
    meta: Pick<Entry, 'kind' | 'id' | 'version' | 'build' | 'title' | 'label'>
  ): Entry {
    const headline = headlineFor(release, meta.title)
    return {
      ...meta,
      date: release.date,
      dateLabel: release.dateLabel,
      shortDateLabel: release.shortDateLabel,
      intro: release.intro,
      video: release.video,
      highlights: release.highlights,
      sections: release.sections,
      count: release.itemCount,
      highlightCount: release.highlights.length,
      headline,
      summary: summaryFor(release, headline),
      latest: false,
      groupId: null,
      buildCount: 0,
    }
  }

  const stable = releases.map((release) =>
    toEntry(release, {
      kind: 'stable',
      id: release.slug,
      version: release.version,
      build: 0,
      title: `Enconvo ${release.version}`,
      label: `v${release.version}`,
    })
  )
  if (stable[0]) {
    stable[0].latest = true
  }

  const builds = betas
    .map((beta) =>
      toEntry(beta, {
        kind: 'beta',
        id: beta.slug,
        version: beta.targetVersion,
        build: beta.betaNumber,
        title: `Enconvo ${beta.targetVersion} Beta ${beta.betaNumber}`,
        label: `v${beta.targetVersion} Beta ${beta.betaNumber}`,
      })
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        compareVersions(b.version, a.version) ||
        b.build - a.build
    )

  // In "All", a version still in beta shows only its newest build.
  const released = new Set(stable.map((entry) => entry.version))
  const heads: Entry[] = []
  for (const build of builds) {
    if (
      released.has(build.version) ||
      heads.some((head) => head.version === build.version)
    ) {
      continue
    }

    heads.push({
      ...build,
      groupId: slugForVersion(build.version),
      buildCount: builds.filter((item) => item.version === build.version)
        .length,
    })
  }

  return { stable, builds, heads }
}

export function withoutNotes(entry: Entry): Entry {
  return { ...entry, intro: '', highlights: [], sections: [], partial: true }
}

// What a search matches against, lowercased. The pages build it in the browser instead of
// shipping it, since it repeats every entry's text.
const searchTexts = new WeakMap<Entry, string>()
export function searchTextFor(entry: Entry) {
  let text = searchTexts.get(entry)
  if (text === undefined) {
    const version =
      entry.kind === 'beta'
        ? `${entry.version}-beta.${entry.build}`
        : entry.version
    const beta =
      entry.kind === 'beta'
        ? [`beta ${entry.build}`, `${entry.version} beta ${entry.build}`]
        : []
    text = plainText(
      [
        version,
        `v${version}`,
        entry.date,
        entry.dateLabel,
        entry.intro,
        ...entry.highlights,
        ...entry.sections.flatMap((section) => [
          section.title,
          section.lede,
          ...section.items,
        ]),
        ...beta,
      ].join('\n')
    ).toLowerCase()
    searchTexts.set(entry, text)
  }

  return text
}

import type { NextApiRequest, NextApiResponse } from 'next'

/**
 * Where browsers send what the Content-Security-Policy-Report-Only header (next.config.js) would
 * have blocked: `report-uri` posts one `application/csp-report` object, the Reporting API
 * (`report-to`, Reporting-Endpoints) posts an `application/reports+json` array. Each report becomes
 * one `csp-report` line in the Worker's logs, with the directive, the blocked resource's origin
 * and the page's path, and nothing about the visitor: no query string, IP address or cookie.
 *
 * One page with a stray resource reports it on every visit, so each isolate logs a given report
 * at most once per REPEAT_MS and no more than LINES_PER_MINUTE lines in all.
 */

export const config = { api: { bodyParser: false } }

const MAX_BODY_BYTES = 16 * 1024
const MAX_REPORTS_PER_REQUEST = 20
const REPEAT_MS = 10 * 60 * 1000
const LINES_PER_MINUTE = 60
const MAX_REMEMBERED = 500
const CONTENT_TYPES = ['application/csp-report', 'application/reports+json']
// The segment after these is a code, id or other value of the visitor's (src/pages/**/[...]).
const ID_BEFORE = new Set(['i', 'redeem', 'share', 'go', 'payouts'])
// Browser extensions inject their own scripts and styles; their reports say nothing about the site.
const EXTENSION_SCHEMES = /^(?:chrome|moz|safari-web|ms-browser)-extension$/

const lastLogged = new Map<string, number>()
let minute = 0
let linesThisMinute = 0
let suppressed = 0

export interface CspViolation {
  directive: string
  blocked: string
  page: string
  host: string
  source: string
  disposition: string
}

/** The origin of an address, or the keyword a report gives instead (inline, eval, data, blob). */
export function originOf(value: unknown): string {
  if (typeof value !== 'string' || !value) return '-'
  try {
    const url = new URL(value)
    if (/^(?:https?|wss?):$/.test(url.protocol)) return url.origin
    return url.protocol.slice(0, -1)
  } catch {
    return /^[a-z][a-z0-9-]{0,31}$/i.test(value) ? value : 'other'
  }
}

/** The page's host and path, with codes and ids in the path replaced by `:id`. */
export function pageOf(value: unknown): { host: string; page: string } {
  try {
    const url = new URL(String(value))
    const segments = url.pathname.split('/')
    const page = segments
      .map((segment, index) =>
        (index > 0 && ID_BEFORE.has(segments[index - 1])) ||
        (index > 1 && segments[index - 2] === 'go' && segment)
          ? ':id'
          : segment
      )
      .join('/')
      .replace(/[^\w/:.@~-]/g, '_')
      .slice(0, 200)
    return { host: url.host, page }
  } catch {
    return { host: '-', page: '-' }
  }
}

function text(value: unknown, max = 64): string {
  return typeof value === 'string' && value
    ? value.replace(/[^\w:.-]/g, '_').slice(0, max)
    : '-'
}

/** The violations in a body of either format; anything else gives none. */
export function parseReports(
  contentType: string,
  body: string
): CspViolation[] {
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    return []
  }
  const raw: Record<string, unknown>[] = []
  if (contentType === 'application/csp-report') {
    const report = (data as { 'csp-report'?: unknown })?.['csp-report']
    if (report && typeof report === 'object') {
      const r = report as Record<string, unknown>
      raw.push({
        directive: r['effective-directive'] || r['violated-directive'],
        blocked: r['blocked-uri'],
        document: r['document-uri'],
        source: r['source-file'],
        disposition: r.disposition,
      })
    }
  } else if (Array.isArray(data)) {
    for (const entry of data.slice(0, MAX_REPORTS_PER_REQUEST)) {
      if (
        entry?.type !== 'csp-violation' ||
        !entry.body ||
        typeof entry.body !== 'object'
      )
        continue
      const b = entry.body as Record<string, unknown>
      raw.push({
        directive: b.effectiveDirective,
        blocked: b.blockedURL,
        document: b.documentURL || entry.url,
        source: b.sourceFile,
        disposition: b.disposition,
      })
    }
  }
  return raw.flatMap((r) => {
    const blocked = originOf(r.blocked)
    const source = originOf(r.source)
    if (EXTENSION_SCHEMES.test(blocked) || EXTENSION_SCHEMES.test(source))
      return []
    // Firefox and Safari name the directive with its sources ("img-src 'self' …"): keep the name.
    const directive = text(String(r.directive || '').split(' ')[0])
    return [
      {
        directive,
        blocked,
        source,
        disposition: text(r.disposition, 16),
        ...pageOf(r.document),
      },
    ]
  })
}

/** The log line for a violation, or null when it was logged lately or the minute's budget is spent. */
export function logLine(
  violation: CspViolation,
  now = Date.now()
): string | null {
  const key = `${violation.directive} ${violation.blocked} ${violation.host}${violation.page}`
  const last = lastLogged.get(key)
  if (last !== undefined && now - last < REPEAT_MS) return null
  const thisMinute = Math.floor(now / 60_000)
  let dropped = ''
  if (thisMinute !== minute) {
    // How many lines the last full minute left out.
    if (suppressed > 0) dropped = ` dropped=${suppressed}`
    minute = thisMinute
    linesThisMinute = 0
    suppressed = 0
  }
  if (linesThisMinute >= LINES_PER_MINUTE) {
    suppressed++
    return null
  }
  linesThisMinute++
  if (lastLogged.size >= MAX_REMEMBERED) lastLogged.clear()
  lastLogged.set(key, now)
  const { directive, blocked, host, page, source, disposition } = violation
  return `csp-report directive=${directive} blocked=${blocked} page=${host}${page} source=${source} disposition=${disposition}${dropped}`
}

async function readBody(req: NextApiRequest): Promise<string | null> {
  if (Number(req.headers['content-length']) > MAX_BODY_BYTES) return null
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer =
      typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer)
    size += buffer.length
    if (size > MAX_BODY_BYTES) return null
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    res.status(405).end()
    return
  }
  const contentType = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  if (!CONTENT_TYPES.includes(contentType)) {
    res.status(415).end()
    return
  }
  const body = await readBody(req)
  if (body === null) {
    res.status(413).end()
    return
  }
  for (const violation of parseReports(contentType, body)) {
    const line = logLine(violation)
    if (line) console.warn(line)
  }
  res.status(204).end()
}

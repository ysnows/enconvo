#!/usr/bin/env node
// Refuses a deploy of anything but the newest commit on GitHub's main. A deploy uploads whatever this
// folder builds, so a clone that is behind, ahead or edited would put that on www.enconvo.com.
//
//   node scripts/deploy-guard.mjs                before the build: a clean tree at origin/main
//   node scripts/deploy-guard.mjs --after-build  right before the upload: still a clean tree at
//                                                origin/main, so the upload is what was checked (a
//                                                file edited during the build stops it). Only the
//                                                files the build regenerates from committed ones may
//                                                differ.
//
// The first run notes HEAD and the time in .git/enconvo-deploy-guard.json; the run after the build
// refuses unless HEAD is still that commit and no tracked file was written since, so an edit that
// was undone again before the build ended, or a pull during the build, stops the upload too. The
// note is used once and lasts 3 hours.
//
// origin must be github.com/ysnows/enconvo itself (HTTPS or SSH): a mirror or another server with a
// repository of that name doesn't count, since its main need not be GitHub's. It fetches main from
// origin first. Exit codes: 0 deploy, 1 refused, 2 superseded (HEAD is an older commit of main: in
// CI a later run deploys the tip instead).
// DEPLOY_GUARD_OVERRIDE="<reason>" deploys anyway, with a loud warning. It is for emergencies only.

import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BRANCH = 'main'
const TRACKING = `refs/remotes/origin/${BRANCH}`
// What the build writes over a committed file, from committed files only (the prebuild script).
const REGENERATED = new Set(['src/i18n/message-map.json'])
const NOTE = 'enconvo-deploy-guard.json'
const NOTE_LIFETIME = 3 * 60 * 60 * 1000
const OK = 0
const REFUSED = 1
const SUPERSEDED = 2

/**
 * Whether a remote URL is GitHub's ysnows/enconvo: https://github.com/ysnows/enconvo(.git),
 * ssh://git@github.com/ysnows/enconvo(.git) or git@github.com:ysnows/enconvo(.git). GitHub's names
 * are case-insensitive. Credentials in an HTTPS URL are allowed but never printed.
 */
export function isProductionRemote(remote) {
  const repoPath = /^\/?ysnows\/enconvo(?:\.git)?\/?$/i
  const scp = /^git@github\.com:(.+)$/i.exec(remote)
  if (scp) return repoPath.test(scp[1])
  let url
  try {
    url = new URL(remote)
  } catch {
    return false
  }
  if (url.hostname.toLowerCase() !== 'github.com' || url.search || url.hash)
    return false
  if (url.protocol === 'https:')
    return url.port === '' && repoPath.test(url.pathname)
  if (url.protocol === 'ssh:')
    return (
      url.username === 'git' &&
      !url.password &&
      (url.port === '' || url.port === '22') &&
      repoPath.test(url.pathname)
    )
  return false
}

/** Where a remote points, without its credentials, path or anything else in it. */
function remoteHost(remote) {
  const scp = /^[^@/:]+@([^:/]+):/.exec(remote)
  if (scp) return scp[1]
  try {
    return new URL(remote).hostname || 'a local path'
  } catch {
    return 'a local path'
  }
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const afterBuild = process.argv.includes('--after-build')
const override = process.env.DEPLOY_GUARD_OVERRIDE?.trim()
const inActions = process.env.GITHUB_ACTIONS === 'true'

const git = (...args) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()

const tryGit = (...args) => {
  try {
    return { ok: true, out: git(...args) }
  } catch (error) {
    return { ok: false, out: String(error.stderr || error.message).trim() }
  }
}

const short = (sha) => sha.slice(0, 7)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The first reason not to deploy, or null. */
function check() {
  if (!tryGit('rev-parse', '--is-inside-work-tree').ok) {
    return {
      code: REFUSED,
      why: `${root} is not a git checkout. Deploy from a clone of ysnows/enconvo.`,
    }
  }
  // get-url applies any url.<base>.insteadOf rewrite, so this is the address git fetches from.
  const remote = tryGit('remote', 'get-url', 'origin')
  if (!remote.ok)
    return { code: REFUSED, why: 'This clone has no remote named origin.' }
  if (!isProductionRemote(remote.out)) {
    return {
      code: REFUSED,
      why:
        `origin (on ${remoteHost(
          remote.out
        )}) isn't github.com/ysnows/enconvo. ` +
        'Deploy from a clone of that repository, with origin set to its HTTPS or SSH address.',
    }
  }

  {
    // Not trimmed: each line starts with two status columns, the first often a space.
    const lines = execFileSync(
      'git',
      ['status', '--porcelain=v1', '--untracked-files=all'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    )
      .split('\n')
      .filter(Boolean)
      .filter((line) => !(afterBuild && REGENERATED.has(line.slice(3))))
    if (lines.length) {
      const shown = lines.slice(0, 20).map((line) => `    ${line}`)
      if (lines.length > shown.length)
        shown.push(`    … and ${lines.length - shown.length} more`)
      return {
        code: REFUSED,
        why:
          `The working tree has ${plural(
            lines.length,
            'change'
          )} that main on GitHub doesn't have ` +
          `(edited, staged or untracked files)${
            afterBuild
              ? ', made after the first check, so the build may hold them'
              : ''
          }:\n${shown.join('\n')}\n` +
          'Commit and push them, or remove them, and run again.',
      }
    }
  }

  if (afterBuild) {
    const changed = sinceFirstCheck()
    if (changed) return { code: REFUSED, why: changed }
  }

  const fetched = tryGit(
    'fetch',
    '--quiet',
    '--no-tags',
    'origin',
    `+refs/heads/${BRANCH}:${TRACKING}`
  )
  if (!fetched.ok) {
    return {
      code: REFUSED,
      why: `Couldn't fetch ${BRANCH} from origin, so there is no telling whether this is its newest commit:\n    ${fetched.out}`,
    }
  }

  const head = git('rev-parse', 'HEAD')
  const tip = git('rev-parse', TRACKING)
  if (head === tip) return null

  const count = (range) => Number(tryGit('rev-list', '--count', range).out) || 0
  if (tryGit('merge-base', '--is-ancestor', head, tip).ok) {
    const behind = count(`${head}..${tip}`)
    return {
      code: SUPERSEDED,
      why: inActions
        ? `This run is for ${short(head)}, but main has moved on to ${short(
            tip
          )} (${plural(behind, 'commit')} newer). ` +
          "A later run deploys the tip; this one stops so it can't roll the site back."
        : `HEAD (${short(head)}) is ${plural(
            behind,
            'commit'
          )} behind origin/${BRANCH} (${short(tip)}). ` +
          `Deploying it would roll the site back. Update the clone (git pull --ff-only) and run again.`,
    }
  }
  if (tryGit('merge-base', '--is-ancestor', tip, head).ok) {
    const ahead = count(`${tip}..${head}`)
    return {
      code: REFUSED,
      why:
        `HEAD (${short(head)}) has ${plural(
          ahead,
          'commit'
        )} that origin/${BRANCH} (${short(tip)}) doesn't. ` +
        'Push them to main first, so the site runs what GitHub has, and run again.',
    }
  }
  return {
    code: REFUSED,
    why:
      `HEAD (${short(head)}) and origin/${BRANCH} (${short(
        tip
      )}) have diverged. ` +
      `Deploy only a checkout of origin/${BRANCH} itself.`,
  }
}

const notePath = () => path.resolve(root, git('rev-parse', '--git-path', NOTE))

/** Before the build: note the commit being checked and when, for the run after the build. */
function noteFirstCheck() {
  const head = tryGit('rev-parse', 'HEAD')
  if (!head.ok) return
  writeFileSync(
    notePath(),
    JSON.stringify({ head: head.out, startedAt: Date.now() }) + '\n'
  )
}

/** After the build: why the build may not be the commit the first run checked, or null. */
function sinceFirstCheck() {
  let note
  try {
    note = JSON.parse(readFileSync(notePath(), 'utf8'))
  } catch {
    note = null
  }
  if (
    !note ||
    typeof note.head !== 'string' ||
    !(Date.now() - note.startedAt < NOTE_LIFETIME)
  ) {
    return (
      "There is no check from before this build (or it is over 3 hours old), so there's no " +
      'telling what the build read. Run the whole deploy again: the guard, the build, then this check.'
    )
  }
  const head = git('rev-parse', 'HEAD')
  if (head !== note.head) {
    return (
      `HEAD moved during the build, from ${short(note.head)} to ${short(
        head
      )}, ` + 'so the build may hold files of both. Run the whole deploy again.'
    )
  }
  const written = git('ls-files', '-z')
    .split('\0')
    .filter((file) => file && !REGENERATED.has(file))
    .filter((file) => {
      try {
        return statSync(path.join(root, file)).mtimeMs > note.startedAt
      } catch {
        return false
      }
    })
  if (!written.length) return null
  const shown = written.slice(0, 20).map((file) => `    ${file}`)
  if (written.length > shown.length)
    shown.push(`    … and ${written.length - shown.length} more`)
  return (
    `${plural(written.length, 'tracked file')} ${
      written.length === 1 ? 'was' : 'were'
    } written during the build, ` +
    `so the build may have read other content than the commit holds:\n${shown.join(
      '\n'
    )}\n` +
    'Run the whole deploy again once nothing else is editing this clone.'
  )
}

const what = afterBuild
  ? 'after the build, still a clean tree at the tip of origin/main'
  : 'clean tree at the tip of origin/main'
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main()

function main() {
  let result
  try {
    if (!afterBuild) noteFirstCheck()
    result = check()
  } catch (error) {
    result = {
      code: REFUSED,
      why: `The guard couldn't read the clone: ${error.message}`,
    }
  }
  if (afterBuild) {
    try {
      rmSync(notePath(), { force: true })
    } catch {}
  }

  if (!result) {
    console.log(
      `deploy-guard: ok, ${what} (${short(git('rev-parse', 'HEAD'))}).`
    )
    process.exit(OK)
  }

  if (override) {
    const bar = '!'.repeat(78)
    console.error(
      [
        bar,
        '!! DEPLOY GUARD OVERRIDDEN (DEPLOY_GUARD_OVERRIDE is set)',
        `!! Reason given: ${override}`,
        '!! This deploy goes ahead although the guard would refuse it:',
        ...result.why.split('\n').map((line) => `!!   ${line}`),
        '!! The site will run this folder, not main on GitHub. Deploy main again once the emergency is over.',
        bar,
      ].join('\n')
    )
    if (inActions)
      console.log(`::warning title=Deploy guard overridden::${override}`)
    process.exit(OK)
  }

  const skipped = inActions && result.code === SUPERSEDED
  console.error(
    `deploy-guard: ${skipped ? 'skipped' : 'refused'}.\n${result.why}`
  )
  if (inActions) {
    const level = skipped ? 'notice' : 'error'
    const title = skipped ? 'Deploy skipped' : 'Deploy refused'
    // A workflow command's message keeps its line breaks escaped.
    const message = result.why
      .replace(/%/g, '%25')
      .replace(/\r/g, '%0D')
      .replace(/\n/g, '%0A')
    console.log(`::${level} title=${title}::${message}`)
  }
  process.exit(result.code)
}

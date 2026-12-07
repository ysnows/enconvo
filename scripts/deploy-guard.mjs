#!/usr/bin/env node
// Refuses a deploy of anything but the newest commit on GitHub's main. A deploy uploads whatever this
// folder builds, so a clone that is behind, ahead or edited would put that on www.enconvo.com.
//
//   node scripts/deploy-guard.mjs             before the build: a clean tree at origin/main
//   node scripts/deploy-guard.mjs --tip-only  right before the upload: still origin/main (the build
//                                             can rewrite generated files, so the tree isn't checked)
//
// It fetches main from origin first. Exit codes: 0 deploy, 1 refused, 2 superseded (HEAD is an older
// commit of main: in CI the newer push's run deploys instead).
// DEPLOY_GUARD_OVERRIDE="<reason>" deploys anyway, with a loud warning. It is for emergencies only.

import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = /[/:]ysnows\/enconvo(\.git)?\/?$/i
const BRANCH = 'main'
const TRACKING = `refs/remotes/origin/${BRANCH}`
const OK = 0
const REFUSED = 1
const SUPERSEDED = 2

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tipOnly = process.argv.includes('--tip-only')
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
  const remote = tryGit('remote', 'get-url', 'origin')
  if (!remote.ok)
    return { code: REFUSED, why: 'This clone has no remote named origin.' }
  if (!REPO.test(remote.out)) {
    return {
      code: REFUSED,
      why: `origin is ${remote.out}, not GitHub's ysnows/enconvo. Deploy from a clone of that repository.`,
    }
  }

  if (!tipOnly) {
    const status = git('status', '--porcelain=v1', '--untracked-files=all')
    if (status) {
      const lines = status.split('\n')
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
          `(edited, staged or untracked files):\n${shown.join('\n')}\n` +
          'Commit and push them, or remove them, and run again.',
      }
    }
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
          "The newer push's run deploys; this one stops so it can't roll the site back."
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

const what = tipOnly
  ? 'HEAD is the tip of origin/main'
  : 'clean tree at the tip of origin/main'
let result
try {
  result = check()
} catch (error) {
  result = {
    code: REFUSED,
    why: `The guard couldn't read the clone: ${error.message}`,
  }
}

if (!result) {
  console.log(`deploy-guard: ok, ${what} (${short(git('rev-parse', 'HEAD'))}).`)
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

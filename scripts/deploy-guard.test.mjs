import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { isProductionRemote } from './deploy-guard.mjs'

// scripts/deploy-guard.mjs: which origins count as GitHub's ysnows/enconvo, that a refusal never
// prints the remote's address, and that the check after the build still refuses an edited tree.
// Git runs on throwaway repositories; GIT_ALLOW_PROTOCOL=file makes any fetch from GitHub fail at
// once, so nothing leaves this machine.

test('only github.com/ysnows/enconvo over HTTPS or SSH is production', () => {
  for (const remote of [
    'https://github.com/ysnows/enconvo',
    'https://github.com/ysnows/enconvo.git',
    'https://github.com/ysnows/enconvo/',
    'https://GitHub.com/YSnows/Enconvo.git',
    'https://x-access-token:abc@github.com/ysnows/enconvo.git',
    'git@github.com:ysnows/enconvo.git',
    'git@github.com:ysnows/enconvo',
    'ssh://git@github.com/ysnows/enconvo.git',
    'ssh://git@github.com:22/ysnows/enconvo',
  ]) {
    assert.ok(isProductionRemote(remote), remote)
  }
  for (const remote of [
    'https://gitlab.example.com/ysnows/enconvo.git',
    'https://mirror.internal/git/ysnows/enconvo.git',
    'https://github.com.evil.example/ysnows/enconvo.git',
    'https://github.com/other/ysnows/enconvo.git',
    'https://github.com/ysnows/enconvo-fork.git',
    'https://github.com/ysnows/enconvo.git?x=1',
    'https://github.com:8443/ysnows/enconvo.git',
    'http://github.com/ysnows/enconvo.git',
    'git@gitlab.com:ysnows/enconvo.git',
    'git@github.com:someone/ysnows/enconvo.git',
    'ssh://deploy@github.com/ysnows/enconvo.git',
    'ssh://git@github.com:2222/ysnows/enconvo.git',
    'file:///srv/git/ysnows/enconvo.git',
    '/srv/git/ysnows/enconvo.git',
    '../ysnows/enconvo',
  ]) {
    assert.ok(!isProductionRemote(remote), remote)
  }
})

function repo(origin) {
  const dir = mkdtempSync(path.join(tmpdir(), 'deploy-guard-'))
  const git = (...args) =>
    execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'test')
  mkdirSync(path.join(dir, 'scripts'))
  mkdirSync(path.join(dir, 'src', 'i18n'), { recursive: true })
  copyFileSync(
    fileURLToPath(new URL('./deploy-guard.mjs', import.meta.url)),
    path.join(dir, 'scripts', 'deploy-guard.mjs')
  )
  writeFileSync(path.join(dir, 'src', 'i18n', 'message-map.json'), '{}\n')
  writeFileSync(path.join(dir, 'page.tsx'), 'export default 1\n')
  git('add', '.')
  git('commit', '-qm', 'base')
  git('remote', 'add', 'origin', origin)
  const run = (...args) =>
    spawnSync(process.execPath, ['scripts/deploy-guard.mjs', ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_ACTIONS: '',
        DEPLOY_GUARD_OVERRIDE: '',
        GIT_ALLOW_PROTOCOL: 'file',
        GIT_TERMINAL_PROMPT: '0',
      },
    })
  return {
    dir,
    run,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  }
}

test('a refused origin is named by its host only, never its address or credentials', () => {
  const { run, cleanup } = repo(
    'https://deployer:s3cret-token@gitlab.example.com/ysnows/enconvo.git'
  )
  try {
    const result = run()
    assert.equal(result.status, 1)
    assert.match(
      result.stderr,
      /on gitlab\.example\.com\) isn't github\.com\/ysnows\/enconvo/
    )
    assert.doesNotMatch(
      result.stderr + result.stdout,
      /s3cret|deployer|\.git\b/
    )
  } finally {
    cleanup()
  }
})

test('after the build, an edited or new file still refuses; a regenerated message map does not', () => {
  const { dir, run, cleanup } = repo('https://github.com/ysnows/enconvo.git')
  try {
    writeFileSync(path.join(dir, 'page.tsx'), 'export default 2\n')
    let result = run('--after-build')
    assert.equal(result.status, 1)
    assert.match(result.stderr, /made after the first check/)
    assert.match(result.stderr, /page\.tsx/)

    execFileSync('git', ['checkout', '--', 'page.tsx'], { cwd: dir })
    writeFileSync(path.join(dir, 'new-page.tsx'), 'export default 3\n')
    result = run('--after-build')
    assert.equal(result.status, 1)
    assert.match(result.stderr, /new-page\.tsx/)

    rmSync(path.join(dir, 'new-page.tsx'))
    // The check before the build notes the commit and the time (it then stops at the fetch).
    assert.match(run().stderr, /Couldn't fetch main from origin/)
    writeFileSync(
      path.join(dir, 'src', 'i18n', 'message-map.json'),
      '{"a":1}\n'
    )
    result = run('--after-build')
    // Past the tree check, it goes on to fetch main, which this test's git refuses.
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Couldn't fetch main from origin/)

    // Before the build, the same change is an edit.
    result = run()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /message-map\.json/)
  } finally {
    cleanup()
  }
})

test('after the build, an edit undone again, a pull or a missing first check refuses', () => {
  const { dir, run, cleanup } = repo('https://github.com/ysnows/enconvo.git')
  const git = (...args) =>
    execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
  try {
    let result = run('--after-build')
    assert.equal(result.status, 1)
    assert.match(result.stderr, /no check from before this build/)

    // Edited and put back during the build: the tree is clean, but the file was written.
    run()
    writeFileSync(path.join(dir, 'page.tsx'), 'export default 2\n')
    writeFileSync(path.join(dir, 'page.tsx'), 'export default 1\n')
    result = run('--after-build')
    assert.equal(result.status, 1)
    assert.match(result.stderr, /1 tracked file was written during the build/)
    assert.match(result.stderr, /page\.tsx/)

    // The note is used once: the same check again has nothing to compare with.
    result = run('--after-build')
    assert.match(result.stderr, /no check from before this build/)

    // A new commit during the build (a pull), clean again afterwards.
    run()
    writeFileSync(path.join(dir, 'other.tsx'), 'export default 4\n')
    git('add', '.')
    git('commit', '-qm', 'pulled')
    result = run('--after-build')
    assert.equal(result.status, 1)
    assert.match(result.stderr, /HEAD moved during the build/)
  } finally {
    cleanup()
  }
})

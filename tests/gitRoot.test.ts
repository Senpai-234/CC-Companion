import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '../src/main/db/database'
import { createCcRepository } from '../src/main/db/repositories/ccRepository'
import { createProjectRepository } from '../src/main/db/repositories/projectRepository'
import { resolveGitRoot } from '../src/main/events/gitRoot'

function git(cwd: string, ...args: string[]) {
  execFileSync('git', args, { cwd, stdio: 'ignore' })
}

function makeRepo() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'cc-git-')))
  const repo = join(base, 'my-app')
  mkdirSync(join(repo, 'packages', 'ui'), { recursive: true })
  git(repo, 'init', '-q')
  git(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init')
  const worktree = join(repo, '.claude', 'worktrees', 'feature-x')
  git(repo, 'worktree', 'add', '-q', worktree)
  const outside = join(base, 'my-app-wt')
  git(repo, 'worktree', 'add', '-q', outside)
  return { base, repo, worktree, outside }
}

describe('resolveGitRoot', () => {
  it('finds the repo root from subfolders and worktrees', () => {
    const { base, repo, worktree, outside } = makeRepo()
    expect(resolveGitRoot(join(repo, 'packages', 'ui'))).toBe(repo)
    expect(resolveGitRoot(worktree)).toBe(repo)
    expect(resolveGitRoot(outside)).toBe(repo)
    expect(resolveGitRoot(base)).toBeNull()
    expect(resolveGitRoot(join(base, 'does-not-exist'))).toBeNull()
  })

  it('maps worktree sessions to the main project', () => {
    const { repo, outside } = makeRepo()
    const db = openDatabase(':memory:')
    const projects = createProjectRepository(db)
    const cc = createCcRepository(db, projects, { repoRoot: resolveGitRoot })
    const ingest = (id: string, dir: string) =>
      cc.ingest({ event_id: id, received_at: '2026-12-12T10:00:00Z', payload: { session_id: id, hook_event_name: 'SessionStart', project_dir: dir } })
    const a = ingest('a', join(repo, 'packages', 'ui'))
    const b = ingest('b', outside)
    expect(a?.projectCreated).toBe(true)
    expect(b?.projectId).toBe(a?.projectId)
    expect(projects.list().map((p) => p.name)).toEqual(['my-app'])
  })
})

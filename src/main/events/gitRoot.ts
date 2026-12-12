import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'

const cache = new Map<string, string | null>()

/**
 * Main repository folder for `folder` (spec 6): the Git root, and for a
 * worktree (e.g. `.claude/worktrees/...` of the desktop app) the repository
 * that owns it, via `git rev-parse --git-common-dir`. null when the folder is
 * not in a Git repository, does not exist here, or git is unavailable.
 */
export function resolveGitRoot(folder: string): string | null {
  if (cache.has(folder)) return cache.get(folder)!
  let root: string | null = null
  try {
    if (existsSync(folder)) {
      const out = execFileSync(
        'git',
        ['-C', folder, 'rev-parse', '--path-format=absolute', '--git-common-dir', '--show-toplevel'],
        { timeout: 2000, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      )
      const [commonDir, topLevel] = out.split(/\r?\n/).map((l) => l.trim())
      // git prints forward slashes; resolve() gives the platform's native form.
      if (commonDir && basename(commonDir) === '.git') root = resolve(dirname(commonDir))
      else root = topLevel ? resolve(topLevel) : null
    }
  } catch {
    root = null
  }
  cache.set(folder, root)
  return root
}

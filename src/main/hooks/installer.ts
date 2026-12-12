import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, isAbsolute } from 'node:path'
import { addOurHooks, HOOK_EVENTS, parseSettings, readOurHooks, removeOurHooks, toForwardSlashes } from './settingsMerge'

export const HOOK_FILE_NAME = 'hook.js'

export interface HookInstallStatus {
  /** All events carry our hook and the hook file exists. */
  connected: boolean
  /** Some, but not all, of our entries are present. */
  partial: boolean
  nodePath: string | null
  hookPath: string
  hookFileExists: boolean
  denyRuleActive: boolean
  denyRule: string
  settingsPath: string
  /** settings.json could not be read (invalid JSON etc.). */
  error: string | null
}

export interface InstallResult {
  backupPath: string | null
  hadComments: boolean
  nodePath: string
}

export interface InstallerOptions {
  dataDir: string
  /** Defaults to ~/.claude/settings.json */
  settingsPath?: string
  hookSource: string
  findNode?: () => Promise<string | null>
  now?: () => Date
  home?: string
}

/** Locates node(.exe) via `where node` / `which node` (spec 5.4). */
export function findNodeOnPath(): Promise<string | null> {
  const [cmd, args] = process.platform === 'win32' ? ['where', ['node']] : ['which', ['node']]
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 3000, windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null)
      const first = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && existsSync(l) && (process.platform !== 'win32' || /\.exe$/i.test(l)))
      resolve(first ?? null)
    })
  })
}

/** Deny rule for the data folder in Claude Code's permission syntax. */
export function denyRuleFor(dataDir: string, home = homedir()): string {
  const rel = relative(home, dataDir)
  if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return `Read(~/${toForwardSlashes(rel)}/**)`
  return `Read(//${toForwardSlashes(dataDir).replace(/^\/+/, '')}/**)`
}

function timestamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function writeAtomic(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.cccompanion-tmp`
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, file)
}

export function createHookInstaller(options: InstallerOptions) {
  const home = options.home ?? homedir()
  const settingsPath = options.settingsPath ?? join(home, '.claude', 'settings.json')
  const hookPath = join(options.dataDir, HOOK_FILE_NAME)
  const denyRule = denyRuleFor(options.dataDir, home)
  const findNode = options.findNode ?? findNodeOnPath
  const now = options.now ?? (() => new Date())

  function readSettings() {
    if (!existsSync(settingsPath)) return { settings: {}, hadComments: false, exists: false }
    const text = readFileSync(settingsPath, 'utf8')
    try {
      return { ...parseSettings(text), exists: true }
    } catch (err) {
      throw new Error(
        `${settingsPath} ist kein gültiges JSON (${err instanceof Error ? err.message : String(err)}). Es wurde nichts geändert.`
      )
    }
  }

  function backup(): string | null {
    if (!existsSync(settingsPath)) return null
    let target = `${settingsPath}.bak-${timestamp(now())}`
    for (let i = 2; existsSync(target); i++) target = `${settingsPath}.bak-${timestamp(now())}-${i}`
    copyFileSync(settingsPath, target)
    return target
  }

  return {
    hookPath,
    settingsPath,

    status(): HookInstallStatus {
      const base = { hookPath, hookFileExists: existsSync(hookPath), denyRule, settingsPath }
      try {
        const { settings } = readSettings()
        const ours = readOurHooks(settings)
        const permissions = settings['permissions'] as { deny?: unknown } | undefined
        const deny = Array.isArray(permissions?.deny) ? permissions.deny : []
        const complete = HOOK_EVENTS.every((e) => ours.events.includes(e))
        return {
          ...base,
          connected: complete && base.hookFileExists,
          partial: ours.events.length > 0 && !(complete && base.hookFileExists),
          nodePath: ours.nodePath,
          denyRuleActive: deny.includes(denyRule),
          error: null
        }
      } catch (err) {
        return {
          ...base,
          connected: false,
          partial: false,
          nodePath: null,
          denyRuleActive: false,
          error: err instanceof Error ? err.message : String(err)
        }
      }
    },

    async install(opts: { addDenyRule: boolean }): Promise<InstallResult> {
      const nodePath = await findNode()
      if (!nodePath) {
        throw new Error(
          'Node.js wurde nicht gefunden („where node“ ohne Ergebnis). Bitte Node.js installieren und die App neu starten.'
        )
      }
      // Parse before touching anything: invalid JSON aborts without writing.
      const { settings, hadComments } = readSettings()
      mkdirSync(options.dataDir, { recursive: true })
      writeAtomic(hookPath, options.hookSource)
      const backupPath = backup()
      const next = addOurHooks(settings, { nodePath, hookPath, denyRule: opts.addDenyRule ? denyRule : null }, [denyRule])
      writeAtomic(settingsPath, `${JSON.stringify(next, null, 2)}\n`)
      return { backupPath, hadComments, nodePath }
    },

    /** Removes only our entries (and our deny rule). The hook file stays harmlessly in place. */
    uninstall(): { backupPath: string | null } {
      if (!existsSync(settingsPath)) return { backupPath: null }
      const { settings } = readSettings()
      const next = removeOurHooks(settings, [denyRule])
      if (JSON.stringify(next) === JSON.stringify(settings)) return { backupPath: null }
      const backupPath = backup()
      writeAtomic(settingsPath, `${JSON.stringify(next, null, 2)}\n`)
      return { backupPath }
    }
  }
}

export type HookInstaller = ReturnType<typeof createHookInstaller>

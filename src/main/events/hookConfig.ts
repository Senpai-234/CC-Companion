import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface HookConfig {
  port: number
  token: string
}

export const HOOK_CONFIG_FILE = 'hook-config.json'
export const QUEUE_FILE = 'queue.jsonl'

export function readHookConfig(dir: string): Partial<HookConfig> {
  try {
    const parsed = JSON.parse(readFileSync(join(dir, HOOK_CONFIG_FILE), 'utf8')) as Partial<HookConfig>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/** Keeps the existing token so a running Claude Code hook never sees a mismatch. */
export function loadOrCreateToken(dir: string): string {
  const existing = readHookConfig(dir).token
  return typeof existing === 'string' && existing.length >= 32 ? existing : randomBytes(32).toString('hex')
}

/** Writes atomically: the hook reads this file on every call (spec 10, port change). */
export function writeHookConfig(dir: string, config: HookConfig): void {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, HOOK_CONFIG_FILE)
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(config, null, 2), 'utf8')
  renameSync(tmp, file)
}

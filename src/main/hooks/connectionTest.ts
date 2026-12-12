import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { HookEnvelope } from '@shared/ccEvents'
import type { ConnectionTestResult } from '@shared/types'
import { QUEUE_FILE } from '../events/hookConfig'

export const TEST_EVENT = 'CCCompanionConnectionTest'
const WAIT_MS = 4000

const pending = new Map<string, () => void>()

/** Called by the event hub for every incoming event; true if it was a test event. */
export function consumeTestEvent(envelope: HookEnvelope): boolean {
  if (envelope.payload.hook_event_name !== TEST_EVENT) return false
  const id = envelope.payload['test_id']
  if (typeof id === 'string') pending.get(id)?.()
  return true
}

/**
 * Runs the installed hook exactly like Claude Code would (node + hook.js,
 * event JSON on stdin) and waits for the event to arrive (spec 5.4).
 */
export async function runConnectionTest(nodePath: string, hookPath: string, dataDir: string): Promise<ConnectionTestResult> {
  if (!existsSync(hookPath)) return { ok: false, message: 'Hook-Datei fehlt. Bitte zuerst „Verbinden“.', ms: 0 }
  const testId = randomUUID()
  const started = Date.now()
  const received = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), WAIT_MS)
    pending.set(testId, () => {
      clearTimeout(timer)
      resolve(true)
    })
  })

  const env = { ...process.env }
  delete env['CC_COMPANION_DIR']
  delete env['ELECTRON_RUN_AS_NODE']
  const exit = new Promise<{ code: number | null; output: string; error?: string }>((resolve) => {
    try {
      const child = spawn(nodePath, [hookPath], { env, windowsHide: true })
      let output = ''
      child.stdout.on('data', (d) => (output += d))
      child.stderr.on('data', (d) => (output += d))
      child.on('error', (err) => resolve({ code: null, output, error: err.message }))
      child.on('close', (code) => resolve({ code, output }))
      child.stdin.end(
        JSON.stringify({ session_id: `connection-test-${testId}`, hook_event_name: TEST_EVENT, test_id: testId })
      )
    } catch (err) {
      resolve({ code: null, output: '', error: err instanceof Error ? err.message : String(err) })
    }
  })

  const [ok, proc] = await Promise.all([received, exit])
  pending.delete(testId)
  const ms = Date.now() - started
  if (proc.error) return { ok: false, message: `Node konnte nicht gestartet werden: ${proc.error}`, ms }
  if (proc.output.trim()) return { ok: false, message: `Der Hook hat unerwartet etwas ausgegeben: ${proc.output.trim().slice(0, 200)}`, ms }
  if (proc.code !== 0) return { ok: false, message: `Der Hook endete mit Code ${proc.code}.`, ms }
  if (ok) return { ok: true, message: `Verbindung funktioniert. Das Test-Event kam in ${ms} ms an.`, ms }
  const queued = (() => {
    try {
      return readFileSync(join(dataDir, QUEUE_FILE), 'utf8').includes(testId)
    } catch {
      return false
    }
  })()
  return {
    ok: false,
    message: queued
      ? 'Der Hook läuft, erreicht die App aber nicht. Das Event wurde in die Warteschlange gelegt.'
      : 'Das Test-Event ist nicht angekommen.',
    ms
  }
}

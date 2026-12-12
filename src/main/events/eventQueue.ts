import { existsSync, readFileSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { hookEnvelopeSchema, type HookEnvelope } from '@shared/ccEvents'
import { QUEUE_FILE } from './hookConfig'

/**
 * Reads events that hook.cjs queued while the app was not running (spec 5.1),
 * sorted by time and without duplicates. The file is moved aside first so
 * hooks firing meanwhile start a fresh queue instead of racing with us.
 */
export function drainQueue(dir: string): HookEnvelope[] {
  const file = join(dir, QUEUE_FILE)
  if (!existsSync(file)) return []
  const processing = `${file}.${Date.now()}.processing`
  try {
    renameSync(file, processing)
  } catch {
    return []
  }
  let text = ''
  try {
    text = readFileSync(processing, 'utf8')
  } finally {
    try {
      unlinkSync(processing)
    } catch {
      /* ignore */
    }
  }
  return parseQueue(text)
}

export function parseQueue(text: string): HookEnvelope[] {
  const seen = new Set<string>()
  const events: HookEnvelope[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const envelope = hookEnvelopeSchema.parse(JSON.parse(line))
      if (seen.has(envelope.event_id)) continue
      seen.add(envelope.event_id)
      events.push(envelope)
    } catch {
      // A broken line (e.g. a hook killed mid-write) is skipped.
    }
  }
  return events.sort((a, b) => (a.received_at < b.received_at ? -1 : a.received_at > b.received_at ? 1 : 0))
}

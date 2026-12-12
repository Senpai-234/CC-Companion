import { z } from 'zod'
import type { SessionStatus } from './types'

/**
 * Raw hook payload. Claude Code adds fields over time, so everything except the
 * two keys we route on is optional and unknown keys pass through (spec 10).
 */
export const hookPayloadSchema = z
  .object({
    session_id: z.string().min(1),
    hook_event_name: z.string().min(1),
    cwd: z.string().optional(),
    project_dir: z.string().optional(),
    transcript_path: z.string().optional(),
    agent_id: z.string().optional(),
    agent_type: z.string().optional(),
    tool_name: z.string().optional(),
    tool_use_id: z.string().optional(),
    tool_input: z.unknown().optional(),
    tool_response: z.unknown().optional(),
    prompt: z.string().optional(),
    message: z.string().optional(),
    title: z.string().optional(),
    notification_type: z.string().optional(),
    source: z.string().optional(),
    reason: z.string().optional(),
    model: z.unknown().optional(),
    session_title: z.string().optional(),
    error: z.unknown().optional(),
    error_details: z.unknown().optional(),
    background_tasks: z.unknown().optional(),
    last_assistant_message: z.unknown().optional(),
    task_id: z.union([z.string(), z.number()]).optional(),
    task_subject: z.string().optional()
  })
  .passthrough()

export type HookPayload = z.infer<typeof hookPayloadSchema>

/** What hook.cjs sends (and what queue.jsonl lines contain). */
export const hookEnvelopeSchema = z.object({
  event_id: z.string().min(1).max(100),
  received_at: z.string().min(1),
  payload: hookPayloadSchema
})

export type HookEnvelope = z.infer<typeof hookEnvelopeSchema>

export const WAITING_NOTIFICATION_TYPES = new Set([
  'permission_prompt',
  'elicitation_dialog',
  'elicitation_url_dialog',
  'agent_needs_input'
])

export const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure'])

/** Ordering for the project status: the "loudest" active session wins (spec 5.3). */
export const STATUS_PRIORITY: SessionStatus[] = [
  'waiting',
  'error',
  'working',
  'stale',
  'background',
  'interrupted',
  'done',
  'idle',
  'ended'
]

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  idle: 'Bereit',
  working: 'Arbeitet …',
  waiting: 'Wartet auf dich',
  done: 'Fertig – wartet auf nächsten Prompt',
  background: 'Hintergrundarbeit läuft',
  interrupted: 'Abgebrochen',
  error: 'Fehler',
  ended: 'Beendet',
  stale: 'Keine Rückmeldung'
}

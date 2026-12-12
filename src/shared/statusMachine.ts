import { TOOL_EVENTS, WAITING_NOTIFICATION_TYPES, type HookPayload } from './ccEvents'
import type { SessionStatus } from './types'

/** The part of a cc_sessions row the status machine owns. */
export interface SessionState {
  status: SessionStatus
  statusDetail: string | null
  title: string | null
  model: string | null
  lastTool: string | null
  lastPrompt: string | null
  openToolUseId: string | null
  openToolName: string | null
  openToolSince: string | null
  lastEventAt: string | null
  startedAt: string | null
  endedAt: string | null
}

export const INITIAL_SESSION: SessionState = {
  status: 'idle',
  statusDetail: null,
  title: null,
  model: null,
  lastTool: null,
  lastPrompt: null,
  openToolUseId: null,
  openToolName: null,
  openToolSince: null,
  lastEventAt: null,
  startedAt: null,
  endedAt: null
}

const STALE_AFTER_MS = 10 * 60_000
const STALE_TOOL_AFTER_MS = 30 * 60_000

function text(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>
    for (const key of ['display_name', 'name', 'id', 'type', 'message']) {
      if (typeof v[key] === 'string') return v[key] as string
    }
  }
  return null
}

function hasBackgroundTasks(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'number') return value > 0
  if (value && typeof value === 'object') return Object.keys(value).length > 0
  return false
}

/**
 * Applies one hook event to a session (spec 5.3). Pure; `at` is the time the
 * hook fired. Events older than the last one seen (async hooks can arrive out
 * of order) only refresh informational fields, never the status.
 */
export function applyEvent(prev: SessionState, payload: HookPayload, at: string): SessionState {
  const next: SessionState = { ...prev }
  const outOfOrder = prev.lastEventAt !== null && at < prev.lastEventAt
  if (!outOfOrder) next.lastEventAt = at
  next.startedAt ??= at

  const setStatus = (status: SessionStatus, detail: string | null = null) => {
    if (outOfOrder) return
    // An ended session only comes back through a new SessionStart.
    if (prev.status === 'ended' && payload.hook_event_name !== 'SessionStart') return
    next.status = status
    next.statusDetail = detail
  }
  const clearOpenTool = () => {
    if (outOfOrder) return
    next.openToolUseId = null
    next.openToolName = null
    next.openToolSince = null
  }

  const event = payload.hook_event_name
  if (TOOL_EVENTS.has(event)) {
    const tool = payload.tool_name ?? null
    if (!outOfOrder && tool) next.lastTool = tool
    if (event === 'PreToolUse') {
      if (!outOfOrder) {
        next.openToolUseId = payload.tool_use_id ?? null
        next.openToolName = tool
        next.openToolSince = at
      }
    } else if (!payload.tool_use_id || payload.tool_use_id === next.openToolUseId) {
      clearOpenTool()
    }
    setStatus('working', tool)
    return next
  }

  switch (event) {
    case 'SessionStart':
      next.model = text(payload.model) ?? next.model
      next.title = payload.session_title ?? next.title
      next.endedAt = null
      clearOpenTool()
      setStatus('idle')
      break
    case 'UserPromptSubmit':
      if (!outOfOrder && payload.prompt) next.lastPrompt = payload.prompt
      clearOpenTool()
      setStatus('working')
      break
    case 'PermissionRequest':
      setStatus('waiting', payload.tool_name ?? null)
      break
    case 'Notification':
      if (payload.notification_type && WAITING_NOTIFICATION_TYPES.has(payload.notification_type)) {
        setStatus('waiting', payload.notification_type)
      }
      break
    case 'Stop':
      clearOpenTool()
      setStatus(hasBackgroundTasks(payload.background_tasks) ? 'background' : 'done')
      break
    case 'StopFailure':
      clearOpenTool()
      setStatus('error', text(payload.error) ?? 'unknown')
      break
    case 'Interrupt':
      clearOpenTool()
      setStatus('interrupted', payload.reason ?? null)
      break
    case 'SessionEnd':
      clearOpenTool()
      setStatus('ended', payload.reason ?? null)
      if (!outOfOrder) next.endedAt = at
      break
    default:
      // SubagentStart/Stop, TaskCreated/Completed and unknown events: timeline only.
      break
  }
  return next
}

/**
 * Status as shown right now: a session that stays "working" without events
 * turns "stale" after 10 min, or after 30 min while a tool is running.
 */
export function displayStatus(
  session: Pick<SessionState, 'status' | 'lastEventAt' | 'openToolSince'>,
  now: number
): SessionStatus {
  if (session.status !== 'working' || !session.lastEventAt) return session.status
  const quietFor = now - Date.parse(session.lastEventAt)
  const limit = session.openToolSince ? STALE_TOOL_AFTER_MS : STALE_AFTER_MS
  return quietFor > limit ? 'stale' : 'working'
}

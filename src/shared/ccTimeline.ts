import type { HookPayload } from './ccEvents'

export interface TimelineEntry {
  id: number
  sessionId: string
  at: string
  event: string
  /** Short German description, e.g. "Bearbeitet App.tsx". */
  label: string
  detail: string | null
  subagent: string | null
  kind: 'tool' | 'prompt' | 'wait' | 'done' | 'error' | 'info'
}

function baseName(p: unknown): string | null {
  if (typeof p !== 'string' || !p) return null
  return p.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? p
}

function oneLine(v: unknown, max = 120): string | null {
  if (typeof v !== 'string') return null
  const line = v.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max)}…` : line || null
}

function input(payload: HookPayload): Record<string, unknown> {
  const v = payload.tool_input
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
}

/** German one-liner for a tool call. */
export function describeTool(tool: string, payload: HookPayload): string {
  const i = input(payload)
  const file = baseName(i['file_path'] ?? i['notebook_path'] ?? i['path'])
  switch (tool) {
    case 'Read':
      return file ? `Liest ${file}` : 'Liest Datei'
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return file ? `Bearbeitet ${file}` : 'Bearbeitet Datei'
    case 'Write':
      return file ? `Schreibt ${file}` : 'Schreibt Datei'
    case 'Bash':
    case 'PowerShell':
      return oneLine(i['description'], 80) ?? `Befehl: ${oneLine(i['command'], 80) ?? '…'}`
    case 'Grep':
      return `Sucht „${oneLine(i['pattern'], 60) ?? '…'}“`
    case 'Glob':
      return `Sucht Dateien ${oneLine(i['pattern'], 60) ?? ''}`.trim()
    case 'WebFetch':
      return `Ruft Webseite ab${typeof i['url'] === 'string' ? `: ${new URL(i['url'], 'https://x').hostname}` : ''}`
    case 'WebSearch':
      return `Websuche „${oneLine(i['query'], 60) ?? '…'}“`
    case 'Task':
    case 'Agent':
      return `Startet Subagent${typeof i['subagent_type'] === 'string' ? ` (${i['subagent_type']})` : ''}`
    case 'TaskCreate':
      return `Neue Aufgabe: ${oneLine(i['subject'], 80) ?? '…'}`
    case 'TaskUpdate':
      return 'Aktualisiert Aufgabe'
    case 'TodoWrite':
      return 'Aktualisiert Aufgabenliste'
    default:
      return tool.startsWith('mcp__') ? `MCP: ${tool.split('__').slice(1).join(' · ')}` : tool
  }
}

/**
 * Turns a stored event into a timeline entry, or null for events that would
 * only add noise (PostToolUse duplicates its PreToolUse).
 */
export function describeEvent(
  id: number,
  sessionId: string,
  at: string,
  payload: HookPayload
): TimelineEntry | null {
  const base = { id, sessionId, at, event: payload.hook_event_name, subagent: payload.agent_type ?? null }
  const entry = (kind: TimelineEntry['kind'], label: string, detail: string | null = null): TimelineEntry => ({
    ...base,
    kind,
    label,
    detail
  })
  const tool = payload.tool_name ?? 'Tool'

  switch (payload.hook_event_name) {
    case 'PreToolUse':
      return entry('tool', describeTool(tool, payload))
    case 'PostToolUse':
      return null
    case 'PostToolUseFailure':
      return entry('error', `${tool} fehlgeschlagen`, oneLine(payload['error'], 200))
    case 'UserPromptSubmit':
      return entry('prompt', 'Prompt', oneLine(payload.prompt, 200))
    case 'PermissionRequest':
      return entry('wait', `Braucht Erlaubnis für ${tool}`)
    case 'Notification':
      return entry(
        payload.notification_type === 'permission_prompt' || payload.notification_type?.startsWith('elicitation') ? 'wait' : 'info',
        oneLine(payload.title, 80) ?? 'Hinweis',
        oneLine(payload.message, 200)
      )
    case 'Stop':
      return entry('done', 'Fertig')
    case 'StopFailure':
      return entry('error', 'Fehler', oneLine(typeof payload.error === 'string' ? payload.error : JSON.stringify(payload.error ?? ''), 200))
    case 'Interrupt':
      return entry('info', 'Abgebrochen', payload.reason ?? null)
    case 'SessionStart':
      return entry('info', 'Session gestartet', payload.source ?? null)
    case 'SessionEnd':
      return entry('info', 'Session beendet', payload.reason ?? null)
    case 'SubagentStart':
      return entry('info', `Subagent gestartet${payload.agent_type ? ` (${payload.agent_type})` : ''}`)
    case 'SubagentStop':
      return entry('info', `Subagent fertig${payload.agent_type ? ` (${payload.agent_type})` : ''}`)
    case 'TaskCreated':
      return entry('info', `Aufgabe angelegt: ${oneLine(payload.task_subject, 80) ?? '…'}`)
    case 'TaskCompleted':
      return entry('done', `Aufgabe erledigt: ${oneLine(payload.task_subject, 80) ?? '…'}`)
    default:
      return entry('info', payload.hook_event_name)
  }
}

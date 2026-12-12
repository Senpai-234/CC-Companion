import type { Db } from '../database'
import type { HookEnvelope, HookPayload } from '@shared/ccEvents'
import { todoOpsFor } from '@shared/ccTaskTools'
import { describeEvent, describeTool, type TimelineEntry } from '@shared/ccTimeline'
import { folderName, normalizeProjectPath } from '@shared/paths'
import { applyEvent, INITIAL_SESSION, type SessionState } from '@shared/statusMachine'
import type { CcSession, CcTodo, SessionStatus } from '@shared/types'
import type { ProjectRepository } from './projectRepository'

interface SessionRow {
  session_id: string
  project_id: string | null
  status: SessionStatus | null
  status_detail: string | null
  title: string | null
  model: string | null
  project_dir: string | null
  last_cwd: string | null
  last_event_at: string | null
  last_tool: string | null
  last_action: string | null
  last_prompt: string | null
  open_tool_use_id: string | null
  open_tool_name: string | null
  open_tool_since: string | null
  started_at: string | null
  ended_at: string | null
}

interface EventRow {
  id: number
  session_id: string
  payload_json: string
  received_at: string
}

export interface IngestResult {
  sessionId: string
  projectId: string | null
  projectCreated: boolean
  /** Set when the event changed the session's stored status. */
  statusChanged: { from: SessionStatus | null; to: SessionStatus } | null
}

const RETENTION_DAYS = 30
const MAX_EVENTS_PER_PROJECT = 5000

function toState(row: SessionRow | undefined): SessionState {
  if (!row) return { ...INITIAL_SESSION }
  return {
    status: row.status ?? 'idle',
    statusDetail: row.status_detail,
    title: row.title,
    model: row.model,
    lastTool: row.last_tool,
    lastPrompt: row.last_prompt,
    openToolUseId: row.open_tool_use_id,
    openToolName: row.open_tool_name,
    openToolSince: row.open_tool_since,
    lastEventAt: row.last_event_at,
    startedAt: row.started_at,
    endedAt: row.ended_at
  }
}

export interface CcRepositoryOptions {
  /** Maps a folder to its main repository folder (Git root / worktree owner). */
  repoRoot?: (folder: string) => string | null
}

export function createCcRepository(db: Db, projects: ProjectRepository, options: CcRepositoryOptions = {}) {
  const repoRoot = options.repoRoot ?? (() => null)
  const getSession = db.prepare<[string], SessionRow>('SELECT * FROM cc_sessions WHERE session_id = ?')
  const hasEvent = db.prepare<[string], { one: number }>('SELECT 1 AS one FROM cc_events WHERE event_id = ?')
  const insertEvent = db.prepare(
    'INSERT INTO cc_events (event_id, session_id, event, payload_json, received_at) VALUES (?, ?, ?, ?, ?)'
  )
  const upsertSession = db.prepare(`
    INSERT INTO cc_sessions (session_id, project_id, status, status_detail, title, model, project_dir, last_cwd,
                             last_event_at, last_tool, last_action, last_prompt, open_tool_use_id, open_tool_name,
                             open_tool_since, started_at, ended_at)
    VALUES (@session_id, @project_id, @status, @status_detail, @title, @model, @project_dir, @last_cwd,
            @last_event_at, @last_tool, @last_action, @last_prompt, @open_tool_use_id, @open_tool_name,
            @open_tool_since, @started_at, @ended_at)
    ON CONFLICT(session_id) DO UPDATE SET
      project_id = excluded.project_id, status = excluded.status, status_detail = excluded.status_detail,
      title = excluded.title, model = excluded.model, project_dir = excluded.project_dir,
      last_cwd = excluded.last_cwd, last_event_at = excluded.last_event_at, last_tool = excluded.last_tool,
      last_action = excluded.last_action, last_prompt = excluded.last_prompt,
      open_tool_use_id = excluded.open_tool_use_id, open_tool_name = excluded.open_tool_name,
      open_tool_since = excluded.open_tool_since, started_at = excluded.started_at, ended_at = excluded.ended_at
  `)
  const upsertTodo = db.prepare(`
    INSERT INTO cc_todos (session_id, task_id, subject, status, sort_order, updated_at)
    VALUES (@session_id, @task_id, @subject, COALESCE(@status, 'pending'),
            (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM cc_todos WHERE session_id = @session_id), @updated_at)
    ON CONFLICT(session_id, task_id) DO UPDATE SET
      subject = COALESCE(excluded.subject, cc_todos.subject),
      status = COALESCE(@status, cc_todos.status),
      updated_at = excluded.updated_at
  `)
  const todosFor = db.prepare<[string], { task_id: string; subject: string | null; status: string }>(
    `SELECT task_id, subject, status FROM cc_todos WHERE session_id = ? AND status != 'deleted'
      ORDER BY CASE WHEN task_id GLOB '[0-9]*' THEN CAST(task_id AS INTEGER) END, sort_order`
  )

  /**
   * Maps the session's start folder (fallback: cwd) to a project (spec 6):
   * a known project containing the folder, else the one at its Git root,
   * else a new auto project at the Git root (or the folder itself).
   */
  function resolveProject(payload: HookPayload): { id: string | null; created: boolean } {
    const folder = payload.project_dir ?? payload.cwd
    if (!folder) return { id: null, created: false }
    const direct = projects.findByFolder(normalizeProjectPath(folder))
    if (direct) return { id: direct.id, created: false }
    const root = repoRoot(folder) ?? folder
    const normalizedRoot = normalizeProjectPath(root)
    const existing = projects.findByFolder(normalizedRoot)
    if (existing) return { id: existing.id, created: false }
    const project = projects.create({ name: folderName(root), path: normalizedRoot }, 'auto')
    return { id: project.id, created: true }
  }

  function applyTodos(sessionId: string, payload: HookPayload, at: string): void {
    for (const op of todoOpsFor(payload)) {
      if (op.kind === 'replaceAll') {
        db.prepare('DELETE FROM cc_todos WHERE session_id = ?').run(sessionId)
        op.items.forEach((item, index) =>
          db
            .prepare(
              'INSERT OR REPLACE INTO cc_todos (session_id, task_id, subject, status, sort_order, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
            )
            .run(sessionId, item.taskId, item.subject, item.status, index + 1, at)
        )
      } else {
        upsertTodo.run({
          session_id: sessionId,
          task_id: op.taskId,
          subject: op.subject ?? null,
          status: op.status ?? null,
          updated_at: at
        })
      }
    }
  }

  function toSession(row: SessionRow): CcSession {
    return {
      sessionId: row.session_id,
      projectId: row.project_id,
      status: row.status ?? 'idle',
      statusDetail: row.status_detail,
      title: row.title,
      model: row.model,
      projectDir: row.project_dir,
      lastCwd: row.last_cwd,
      lastEventAt: row.last_event_at,
      lastTool: row.last_tool,
      lastAction: row.last_action,
      lastPrompt: row.last_prompt,
      openToolName: row.open_tool_name,
      openToolSince: row.open_tool_since,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      todos: todosFor.all(row.session_id).map(
        (t): CcTodo => ({ taskId: t.task_id, subject: t.subject, status: t.status })
      )
    }
  }

  return {
    /** Stores one hook event and updates its session. Returns null for duplicates. */
    ingest(envelope: HookEnvelope): IngestResult | null {
      return db.transaction((): IngestResult | null => {
        if (hasEvent.get(envelope.event_id)) return null
        const { payload } = envelope
        const at = envelope.received_at
        const row = getSession.get(payload.session_id)

        let projectId = row?.project_id ?? null
        let projectCreated = false
        if (!projectId) {
          const resolved = resolveProject(payload)
          projectId = resolved.id
          projectCreated = resolved.created
        }

        const prev = toState(row)
        const next = applyEvent(prev, payload, at)
        const newest = !row?.last_event_at || at >= row.last_event_at
        const lastAction =
          newest && payload.hook_event_name === 'PreToolUse' && payload.tool_name
            ? describeTool(payload.tool_name, payload)
            : (row?.last_action ?? null)

        upsertSession.run({
          session_id: payload.session_id,
          project_id: projectId,
          status: next.status,
          status_detail: next.statusDetail,
          title: next.title,
          model: next.model,
          project_dir: payload.project_dir ?? row?.project_dir ?? null,
          last_cwd: (newest ? payload.cwd : undefined) ?? row?.last_cwd ?? null,
          last_event_at: next.lastEventAt,
          last_tool: next.lastTool,
          last_action: lastAction,
          last_prompt: next.lastPrompt,
          open_tool_use_id: next.openToolUseId,
          open_tool_name: next.openToolName,
          open_tool_since: next.openToolSince,
          started_at: next.startedAt,
          ended_at: next.endedAt
        })
        insertEvent.run(envelope.event_id, payload.session_id, payload.hook_event_name, JSON.stringify(payload), at)
        applyTodos(payload.session_id, payload, at)

        return {
          sessionId: payload.session_id,
          projectId,
          projectCreated,
          statusChanged: row?.status === next.status ? null : { from: row?.status ?? null, to: next.status }
        }
      })()
    },

    /** Sessions, newest activity first. Ended sessions only within `endedSince`. */
    listSessions(options: { endedSince?: string; limit?: number } = {}): CcSession[] {
      const rows = db
        .prepare<[string, number], SessionRow>(
          `SELECT * FROM cc_sessions
            WHERE status IS NOT 'ended' OR ended_at >= ?
            ORDER BY last_event_at DESC LIMIT ?`
        )
        .all(options.endedSince ?? '', options.limit ?? 100)
      return rows.map(toSession)
    },

    getSession(sessionId: string): CcSession | null {
      const row = getSession.get(sessionId)
      return row ? toSession(row) : null
    },

    timeline(sessionId: string, limit = 50): TimelineEntry[] {
      const rows = db
        .prepare<[string, number], EventRow>(
          `SELECT id, session_id, payload_json, received_at FROM cc_events
            WHERE session_id = ? AND event != 'PostToolUse'
            ORDER BY received_at DESC, id DESC LIMIT ?`
        )
        .all(sessionId, limit)
      return rows.flatMap((r) => {
        try {
          const entry = describeEvent(r.id, r.session_id, r.received_at, JSON.parse(r.payload_json) as HookPayload)
          return entry ? [entry] : []
        } catch {
          return []
        }
      })
    },

    hasEvent(eventId: string): boolean {
      return Boolean(hasEvent.get(eventId))
    },

    /** Drops events older than 30 days and keeps at most 5000 per project (spec 4). */
    prune(now: Date = new Date()): number {
      const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000).toISOString()
      let removed = db.prepare('DELETE FROM cc_events WHERE received_at < ?').run(cutoff).changes
      removed += db
        .prepare(
          `DELETE FROM cc_events WHERE id IN (
             SELECT id FROM (
               SELECT e.id, ROW_NUMBER() OVER (PARTITION BY s.project_id ORDER BY e.received_at DESC, e.id DESC) AS n
                 FROM cc_events e LEFT JOIN cc_sessions s ON s.session_id = e.session_id
             ) WHERE n > ?
           )`
        )
        .run(MAX_EVENTS_PER_PROJECT).changes
      return removed
    }
  }
}

export type CcRepository = ReturnType<typeof createCcRepository>

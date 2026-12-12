import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../src/main/db/database'
import { createCcRepository } from '../../src/main/db/repositories/ccRepository'
import { createProjectRepository } from '../../src/main/db/repositories/projectRepository'
import type { HookEnvelope, HookPayload } from '../../src/shared/ccEvents'

function setup() {
  const db = openDatabase(':memory:')
  const projects = createProjectRepository(db)
  const cc = createCcRepository(db, projects)
  let n = 0
  const send = (payload: Partial<HookPayload> & { hook_event_name: string }, extra: Partial<HookEnvelope> = {}) =>
    cc.ingest({
      event_id: `e${++n}`,
      received_at: new Date(Date.UTC(2026, 11, 12, 10, 0, n)).toISOString(),
      payload: { session_id: 's1', project_dir: 'C:\\Dev\\App', cwd: 'C:\\Dev\\App', ...payload },
      ...extra
    })
  return { db, projects, cc, send }
}

describe('ccRepository', () => {
  it('creates an auto project from project_dir and tracks the session', () => {
    const { projects, cc, send } = setup()
    const r = send({ hook_event_name: 'SessionStart', model: 'opus' })
    expect(r?.projectCreated).toBe(true)
    const [project] = projects.list()
    expect(project).toMatchObject({ name: 'App', path: 'c:/dev/app', source: 'auto' })

    send({ hook_event_name: 'UserPromptSubmit', prompt: 'Baue X' })
    send({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_use_id: 't1', tool_input: { file_path: 'src/App.tsx' } })
    const [session] = cc.listSessions()
    expect(session).toMatchObject({
      sessionId: 's1',
      projectId: project!.id,
      status: 'working',
      model: 'opus',
      lastPrompt: 'Baue X',
      lastAction: 'Bearbeitet App.tsx',
      openToolName: 'Edit'
    })
  })

  it('maps subfolders and Git Bash paths to the known project', () => {
    const { projects, send } = setup()
    const app = projects.create({ name: 'Meine App', path: 'C:/Dev/App' })
    expect(send({ hook_event_name: 'SessionStart', project_dir: '/c/dev/app/packages/ui' })?.projectId).toBe(app.id)
    expect(projects.list()).toHaveLength(1)
  })

  it('keeps /clear sessions in the same project', () => {
    const { send } = setup()
    const a = send({ hook_event_name: 'SessionStart' })
    send({ hook_event_name: 'SessionEnd', reason: 'clear' })
    const b = send({ hook_event_name: 'SessionStart', session_id: 's2', source: 'clear' })
    expect(b?.projectId).toBe(a?.projectId)
  })

  it('drops duplicate events by event_id', () => {
    const { cc, send } = setup()
    send({ hook_event_name: 'SessionStart' }, { event_id: 'dup' })
    expect(send({ hook_event_name: 'Stop' }, { event_id: 'dup' })).toBeNull()
    expect(cc.listSessions()[0]?.status).toBe('idle')
  })

  it('builds a timeline without PostToolUse and keeps the raw payload', () => {
    const { db, cc, send } = setup()
    send({ hook_event_name: 'UserPromptSubmit', prompt: 'Hallo' })
    send({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: 'a.ts' }, agent_type: 'Explore', agent_id: 'x' })
    send({ hook_event_name: 'PostToolUse', tool_name: 'Read', unknown_new_field: 42 } as never)
    send({ hook_event_name: 'Stop' })
    expect(cc.timeline('s1').map((e) => e.label)).toEqual(['Fertig', 'Liest a.ts', 'Prompt'])
    expect(cc.timeline('s1')[1]?.subagent).toBe('Explore')
    const raw = db.prepare("SELECT payload_json FROM cc_events WHERE event = 'PostToolUse'").get() as { payload_json: string }
    expect(JSON.parse(raw.payload_json).unknown_new_field).toBe(42)
  })

  it('maintains the CC task list when task data arrives', () => {
    const { cc, send } = setup()
    // Hooks run in parallel, so creation events can arrive out of order.
    send({ hook_event_name: 'TaskCreated', task_id: '2', task_subject: 'UI' })
    send({ hook_event_name: 'TaskCreated', task_id: '1', task_subject: 'Schema' })
    send({ hook_event_name: 'PostToolUse', tool_name: 'TaskUpdate', tool_input: { taskId: '1', status: 'in_progress' } })
    send({ hook_event_name: 'TaskCompleted', task_id: '1' })
    expect(cc.listSessions()[0]?.todos).toEqual([
      { taskId: '1', subject: 'Schema', status: 'completed' },
      { taskId: '2', subject: 'UI', status: 'pending' }
    ])
  })

  it('hides ended sessions unless asked for', () => {
    const { cc, send } = setup()
    send({ hook_event_name: 'SessionStart' })
    send({ hook_event_name: 'SessionEnd' })
    expect(cc.listSessions({ endedSince: '2027-01-01' })).toHaveLength(0)
    expect(cc.listSessions({ endedSince: '2026-01-01' })).toHaveLength(1)
  })

  it('prunes old events and caps events per project', () => {
    const { db, cc, send } = setup()
    send({ hook_event_name: 'SessionStart' }, { received_at: '2026-01-01T00:00:00.000Z' })
    send({ hook_event_name: 'Stop' })
    expect(cc.prune(new Date('2026-12-12T12:00:00Z'))).toBe(1)
    expect(db.prepare('SELECT COUNT(*) AS n FROM cc_events').get()).toEqual({ n: 1 })
  })
})

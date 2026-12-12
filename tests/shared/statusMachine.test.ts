import { describe, expect, it } from 'vitest'
import type { HookPayload } from '../../src/shared/ccEvents'
import { applyEvent, displayStatus, INITIAL_SESSION, type SessionState } from '../../src/shared/statusMachine'

let t = 0
const at = () => new Date(Date.UTC(2026, 11, 12, 10, 0, t++)).toISOString()
const ev = (hook_event_name: string, extra: Partial<HookPayload> = {}): HookPayload => ({
  session_id: 's',
  hook_event_name,
  ...extra
})

function run(...events: HookPayload[]): SessionState {
  return events.reduce((s, e) => applyEvent(s, e, at()), { ...INITIAL_SESSION })
}

describe('status machine', () => {
  it('follows a normal turn', () => {
    expect(run(ev('SessionStart', { model: 'claude-opus' })).status).toBe('idle')
    expect(run(ev('SessionStart'), ev('UserPromptSubmit', { prompt: 'Hi' }))).toMatchObject({
      status: 'working',
      lastPrompt: 'Hi'
    })
    expect(run(ev('UserPromptSubmit'), ev('PreToolUse', { tool_name: 'Edit', tool_use_id: 'a' }))).toMatchObject({
      status: 'working',
      statusDetail: 'Edit',
      openToolName: 'Edit',
      openToolUseId: 'a'
    })
    expect(run(ev('PreToolUse', { tool_name: 'Edit', tool_use_id: 'a' }), ev('PostToolUse', { tool_name: 'Edit', tool_use_id: 'a' }))).toMatchObject({
      status: 'working',
      openToolName: null
    })
    expect(run(ev('UserPromptSubmit'), ev('Stop', { background_tasks: [] })).status).toBe('done')
  })

  it('reads the model from string or object', () => {
    expect(run(ev('SessionStart', { model: 'opus' })).model).toBe('opus')
    expect(run(ev('SessionStart', { model: { id: 'x', display_name: 'Opus 5.5' } })).model).toBe('Opus 5.5')
  })

  it('goes to waiting on permission requests and relevant notifications only', () => {
    expect(run(ev('PreToolUse', { tool_name: 'Bash' }), ev('PermissionRequest', { tool_name: 'Bash' })).status).toBe('waiting')
    expect(run(ev('UserPromptSubmit'), ev('Notification', { notification_type: 'permission_prompt' })).status).toBe('waiting')
    expect(run(ev('UserPromptSubmit'), ev('Notification', { notification_type: 'agent_needs_input' })).status).toBe('waiting')
    expect(run(ev('Stop'), ev('Notification', { notification_type: 'idle_prompt' })).status).toBe('done')
    // Permission granted: the tool runs, so working again.
    expect(run(ev('PermissionRequest'), ev('PostToolUse', { tool_name: 'Bash' })).status).toBe('working')
  })

  it('handles background work, errors, interrupts and session end', () => {
    expect(run(ev('Stop', { background_tasks: [{ id: 1 }] })).status).toBe('background')
    expect(run(ev('StopFailure', { error: 'rate_limit' }))).toMatchObject({ status: 'error', statusDetail: 'rate_limit' })
    expect(run(ev('PreToolUse', { tool_name: 'Bash' }), ev('Interrupt', { reason: 'stop' }))).toMatchObject({
      status: 'interrupted',
      openToolName: null
    })
    const ended = run(ev('Stop'), ev('SessionEnd', { reason: 'clear' }))
    expect(ended.status).toBe('ended')
    expect(ended.endedAt).not.toBeNull()
  })

  it('ignores subagent stops and task events for the status', () => {
    expect(run(ev('UserPromptSubmit'), ev('SubagentStart'), ev('SubagentStop')).status).toBe('working')
    expect(run(ev('Stop'), ev('TaskCompleted', { task_id: '1' })).status).toBe('done')
  })

  it('does not let a late event from a subagent tool reopen an ended session', () => {
    expect(run(ev('SessionEnd'), ev('PostToolUse', { tool_name: 'Read' })).status).toBe('ended')
    expect(run(ev('SessionEnd'), ev('SessionStart')).status).toBe('idle')
  })

  it('keeps the status for out-of-order events', () => {
    const s = applyEvent({ ...INITIAL_SESSION }, ev('Stop'), '2026-12-12T10:00:05.000Z')
    const late = applyEvent(s, ev('PreToolUse', { tool_name: 'Read', tool_use_id: 'z' }), '2026-12-12T10:00:04.000Z')
    expect(late).toMatchObject({ status: 'done', openToolName: null, lastEventAt: '2026-12-12T10:00:05.000Z' })
  })

  it('only clears the open tool for the matching tool_use_id', () => {
    const s = run(ev('PreToolUse', { tool_name: 'Bash', tool_use_id: 'b' }), ev('PostToolUse', { tool_name: 'Read', tool_use_id: 'r' }))
    expect(s.openToolName).toBe('Bash')
  })
})

describe('displayStatus', () => {
  const base = { status: 'working' as const, lastEventAt: '2026-12-12T10:00:00.000Z', openToolSince: null }
  const t0 = Date.parse(base.lastEventAt)
  it('turns working into stale after 10 min without events', () => {
    expect(displayStatus(base, t0 + 9 * 60_000)).toBe('working')
    expect(displayStatus(base, t0 + 11 * 60_000)).toBe('stale')
  })
  it('waits 30 min while a tool is running', () => {
    const s = { ...base, openToolSince: base.lastEventAt }
    expect(displayStatus(s, t0 + 20 * 60_000)).toBe('working')
    expect(displayStatus(s, t0 + 31 * 60_000)).toBe('stale')
  })
  it('leaves other statuses alone', () => {
    expect(displayStatus({ ...base, status: 'done' }, t0 + 99 * 60_000)).toBe('done')
  })
})

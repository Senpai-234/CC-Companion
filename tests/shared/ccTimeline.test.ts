import { describe, expect, it } from 'vitest'
import { describeEvent } from '../../src/shared/ccTimeline'

const d = (hook_event_name: string, extra: Record<string, unknown> = {}) =>
  describeEvent(1, 's', '2026-12-12T10:00:00Z', { session_id: 's', hook_event_name, ...extra })

describe('describeEvent', () => {
  it('describes tool calls in German', () => {
    expect(d('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: 'C:\\dev\\src\\App.tsx' } })?.label).toBe('Bearbeitet App.tsx')
    expect(d('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'npm test', description: 'Tests ausführen' } })?.label).toBe('Tests ausführen')
    expect(d('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'npm test' } })?.label).toBe('Befehl: npm test')
    expect(d('PreToolUse', { tool_name: 'mcp__github__create_pr' })?.label).toBe('MCP: github · create_pr')
  })

  it('marks subagent events and hides PostToolUse', () => {
    expect(d('PreToolUse', { tool_name: 'Read', agent_id: 'a1', agent_type: 'Explore' })?.subagent).toBe('Explore')
    expect(d('PostToolUse', { tool_name: 'Read' })).toBeNull()
  })

  it('covers status events', () => {
    expect(d('Stop')?.kind).toBe('done')
    expect(d('StopFailure', { error: 'rate_limit' })).toMatchObject({ kind: 'error', detail: 'rate_limit' })
    expect(d('PermissionRequest', { tool_name: 'Bash' })?.kind).toBe('wait')
    expect(d('SomethingNew')?.label).toBe('SomethingNew')
  })
})

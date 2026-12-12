import { describe, expect, it } from 'vitest'
import { todoOpsFor } from '../../src/shared/ccTaskTools'

const p = (hook_event_name: string, extra: Record<string, unknown> = {}) => ({ session_id: 's', hook_event_name, ...extra })

describe('todoOpsFor', () => {
  it('maps TaskCreated / TaskCompleted', () => {
    expect(todoOpsFor(p('TaskCreated', { task_id: 3, task_subject: 'Tests' }))).toEqual([
      { kind: 'upsert', taskId: '3', subject: 'Tests', status: undefined }
    ])
    expect(todoOpsFor(p('TaskCompleted', { task_id: '3' }))).toEqual([
      { kind: 'upsert', taskId: '3', subject: undefined, status: 'completed' }
    ])
  })

  it('maps TaskCreate and TaskUpdate tool calls incrementally', () => {
    expect(
      todoOpsFor(p('PostToolUse', { tool_name: 'TaskCreate', tool_input: { subject: 'Build' }, tool_response: { task: { id: '7' } } }))
    ).toEqual([{ kind: 'upsert', taskId: '7', subject: 'Build', status: 'pending' }])
    expect(todoOpsFor(p('PostToolUse', { tool_name: 'TaskUpdate', tool_input: { taskId: '7', status: 'in_progress' } }))).toEqual([
      { kind: 'upsert', taskId: '7', subject: undefined, status: 'in_progress' }
    ])
  })

  it('replaces the whole list for TodoWrite', () => {
    const ops = todoOpsFor(
      p('PostToolUse', {
        tool_name: 'TodoWrite',
        tool_input: { todos: [{ content: 'A', status: 'completed' }, { content: 'B', status: 'pending' }, 'junk'] }
      })
    )
    expect(ops).toEqual([
      {
        kind: 'replaceAll',
        items: [
          { taskId: '1', subject: 'A', status: 'completed' },
          { taskId: '2', subject: 'B', status: 'pending' }
        ]
      }
    ])
  })

  it('tolerates unknown tools and malformed input', () => {
    expect(todoOpsFor(p('PostToolUse', { tool_name: 'Read' }))).toEqual([])
    expect(todoOpsFor(p('PostToolUse', { tool_name: 'TaskCreate', tool_response: 'weird' }))).toEqual([])
    expect(todoOpsFor(p('PostToolUse', { tool_name: 'TodoWrite', tool_input: { todos: 'nope' } }))).toEqual([])
    expect(todoOpsFor(p('TaskCreated'))).toEqual([])
  })
})

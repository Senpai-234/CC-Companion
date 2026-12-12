import type { HookPayload } from './ccEvents'

/**
 * Maps Claude Code's task tools onto changes of the cc_todos table (spec 5.2).
 * Claude Code only keeps a task list on some models, and field names have
 * changed between versions, so everything here is tolerant: unknown shapes
 * produce no operation instead of an error.
 */
export type CcTodoStatus = 'pending' | 'in_progress' | 'completed' | 'deleted'

export type TodoOp =
  | { kind: 'upsert'; taskId: string; subject?: string; status?: CcTodoStatus }
  | { kind: 'replaceAll'; items: { taskId: string; subject: string; status: CcTodoStatus }[] }

function str(v: unknown): string | undefined {
  if (typeof v === 'string' && v.trim()) return v
  if (typeof v === 'number') return String(v)
  return undefined
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

function status(v: unknown): CcTodoStatus | undefined {
  switch (v) {
    case 'pending':
    case 'open':
    case 'todo':
      return 'pending'
    case 'in_progress':
    case 'in-progress':
    case 'active':
      return 'in_progress'
    case 'completed':
    case 'done':
      return 'completed'
    case 'deleted':
    case 'cancelled':
      return 'deleted'
    default:
      return undefined
  }
}

export function todoOpsFor(payload: HookPayload): TodoOp[] {
  const event = payload.hook_event_name

  if (event === 'TaskCreated' || event === 'TaskCompleted') {
    const taskId = str(payload.task_id)
    if (!taskId) return []
    return [
      {
        kind: 'upsert',
        taskId,
        subject: str(payload.task_subject),
        status: event === 'TaskCompleted' ? 'completed' : undefined
      }
    ]
  }

  if (event !== 'PostToolUse') return []
  const input = obj(payload.tool_input)
  const response = obj(payload.tool_response)

  switch (payload.tool_name) {
    case 'TaskCreate': {
      const task = obj(response['task'])
      const taskId = str(task['id']) ?? str(response['taskId']) ?? str(response['id']) ?? str(response['task_id'])
      if (!taskId) return []
      return [
        {
          kind: 'upsert',
          taskId,
          subject: str(input['subject']) ?? str(task['subject']),
          status: status(input['status']) ?? 'pending'
        }
      ]
    }
    case 'TaskUpdate': {
      const taskId = str(input['taskId']) ?? str(input['task_id']) ?? str(input['id'])
      if (!taskId) return []
      return [{ kind: 'upsert', taskId, subject: str(input['subject']), status: status(input['status']) }]
    }
    case 'TodoWrite': {
      const todos = input['todos']
      if (!Array.isArray(todos)) return []
      const items = todos.flatMap((raw, index) => {
        const t = obj(raw)
        const subject = str(t['content']) ?? str(t['subject']) ?? str(t['activeForm'])
        if (!subject) return []
        return [{ taskId: str(t['id']) ?? String(index + 1), subject, status: status(t['status']) ?? 'pending' }]
      })
      return [{ kind: 'replaceAll', items }]
    }
    default:
      return []
  }
}

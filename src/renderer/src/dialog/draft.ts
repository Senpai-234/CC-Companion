import type { TaskPriority, TaskStatus } from '@shared/types'

export interface TaskDraft {
  title: string
  projectId: string | null
  idea: string
  priority: TaskPriority
  status: TaskStatus
  tags: string[]
}

export function emptyDraft(projectId: string | null): TaskDraft {
  return { title: '', projectId, idea: '', priority: 'medium', status: 'open', tags: [] }
}

export function draftsEqual(a: TaskDraft, b: TaskDraft): boolean {
  return (
    a.title === b.title &&
    a.projectId === b.projectId &&
    a.idea === b.idea &&
    a.priority === b.priority &&
    a.status === b.status &&
    a.tags.length === b.tags.length &&
    a.tags.every((t, i) => t === b.tags[i])
  )
}

/**
 * Unsaved dialog content is kept in localStorage (inside the app's own data
 * folder), so closing the window by accident loses nothing.
 */
const key = (taskId: string | null) => `task-draft:${taskId ?? 'new'}`

export function loadDraft(taskId: string | null): TaskDraft | null {
  try {
    const raw = localStorage.getItem(key(taskId))
    return raw ? (JSON.parse(raw) as TaskDraft) : null
  } catch {
    return null
  }
}

export function saveDraft(taskId: string | null, draft: TaskDraft): void {
  localStorage.setItem(key(taskId), JSON.stringify(draft))
}

export function clearDraft(taskId: string | null): void {
  localStorage.removeItem(key(taskId))
}

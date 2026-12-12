import type { TaskPriority, TaskStatus } from '@shared/types'
import type { TaskColor, TaskIcon } from '@shared/appearance'

export interface TaskDraft {
  title: string
  projectId: string | null
  idea: string
  priority: TaskPriority
  status: TaskStatus
  color: TaskColor | null
  icon: TaskIcon | null
  tags: string[]
}

export function emptyDraft(projectId: string | null): TaskDraft {
  return { title: '', projectId, idea: '', priority: 'medium', status: 'open', color: null, icon: null, tags: [] }
}

export function draftsEqual(a: TaskDraft, b: TaskDraft): boolean {
  return (
    a.title === b.title &&
    a.projectId === b.projectId &&
    a.idea === b.idea &&
    a.priority === b.priority &&
    a.status === b.status &&
    a.color === b.color &&
    a.icon === b.icon &&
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
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<TaskDraft>
    // Drafts saved by older versions lack colour and icon.
    return { color: null, icon: null, ...parsed } as TaskDraft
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

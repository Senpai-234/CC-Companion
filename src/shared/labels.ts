import type { TaskPriority, TaskStatus } from './types'

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Niedrig',
  medium: 'Mittel',
  high: 'Hoch'
}

export const STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Offen',
  in_progress: 'In Arbeit',
  done: 'Erledigt'
}

export const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high']
export const STATUSES: TaskStatus[] = ['open', 'in_progress', 'done']

/** Offered in the tag field even before they exist in the database. */
export const DEFAULT_TAG_SUGGESTIONS = ['Bug', 'Feature', 'UI', 'Refactor', 'Idee']

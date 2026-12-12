import type { TaskColor, TaskIcon } from './appearance'

export type ProjectSource = 'auto' | 'manual'

export interface Project {
  id: string
  name: string
  /** Normalized folder path, null for idea-only projects. */
  path: string | null
  source: ProjectSource
  color: string | null
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface ProjectSummary extends Project {
  openTaskCount: number
}

export type TaskPriority = 'low' | 'medium' | 'high'
export type TaskStatus = 'open' | 'in_progress' | 'done'

/** Status of a Claude Code session, see spec section 5.3. */
export type SessionStatus =
  | 'idle'
  | 'working'
  | 'waiting'
  | 'done'
  | 'background'
  | 'interrupted'
  | 'error'
  | 'ended'
  | 'stale'

export interface AppInfo {
  version: string
  isDev: boolean
  dataDir: string
  schemaVersion: number
}

export interface Tag {
  id: string
  name: string
  color: string | null
}

export interface Task {
  id: string
  projectId: string | null
  title: string
  idea: string | null
  priority: TaskPriority
  status: TaskStatus
  sortOrder: number
  color: TaskColor | null
  icon: TaskIcon | null
  tags: Tag[]
  createdAt: string
  updatedAt: string
  doneAt: string | null
}

export interface TaskFilter {
  /** undefined = all projects */
  projectId?: string
  statuses?: TaskStatus[]
  priorities?: TaskPriority[]
  /** Task must carry every listed tag. */
  tagIds?: string[]
  search?: string
}

/**
 * Where a dragged task lands: below `beforeId` and above `afterId` (its new
 * neighbours in list order), optionally in another status group.
 */
export interface TaskMove {
  beforeId?: string | null
  afterId?: string | null
  status?: TaskStatus
}

export interface TaskDialogOptions {
  taskId?: string
  projectId?: string | null
}

/** Broadcast from main to every window when stored data changed. */
export type DataScope = 'projects' | 'tasks' | 'tags'

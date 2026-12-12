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

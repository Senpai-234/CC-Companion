import type { TimelineEntry } from './ccTimeline'
import type {
  AppInfo,
  CcSession,
  ConnectionTestResult,
  HookConnectionStatus,
  HookInstallResult,
  EventServerInfo,
  DataScope,
  Project,
  ProjectSummary,
  Tag,
  Task,
  TaskDialogOptions,
  TaskFilter,
  TaskMove
} from './types'
import type { CreateProjectInput, TaskInput, TaskPatch } from './schemas'
import type { PushSettings } from './pushSettings'

/**
 * Single source of truth for renderer -> main calls.
 * Every channel maps to its argument tuple and its resolved result.
 */
export interface IpcContract {
  'app:getInfo': { args: []; result: AppInfo }
  'projects:list': { args: []; result: ProjectSummary[] }
  'projects:create': { args: [input: CreateProjectInput]; result: Project }
  'projects:pickFolder': { args: []; result: string | null }
  'tasks:list': { args: [filter: TaskFilter]; result: Task[] }
  'tasks:get': { args: [id: string]; result: Task | null }
  'tasks:create': { args: [input: TaskInput]; result: Task }
  'tasks:update': { args: [id: string, patch: TaskPatch]; result: Task }
  'tasks:move': { args: [id: string, move: TaskMove]; result: Task }
  'tasks:delete': { args: [id: string]; result: void }
  'tags:list': { args: []; result: Tag[] }
  'taskDialog:open': { args: [options: TaskDialogOptions]; result: void }
  'cc:sessions': { args: []; result: CcSession[] }
  'cc:timeline': { args: [sessionId: string, limit: number]; result: TimelineEntry[] }
  'cc:serverInfo': { args: []; result: EventServerInfo }
  'hooks:status': { args: []; result: HookConnectionStatus }
  'hooks:install': { args: [options: { addDenyRule: boolean }]; result: HookInstallResult }
  'hooks:uninstall': { args: []; result: HookInstallResult }
  'hooks:test': { args: []; result: ConnectionTestResult }
  'push:get': { args: []; result: PushSettings }
  'push:save': { args: [settings: PushSettings]; result: PushSettings }
  'push:test': { args: [settings: PushSettings]; result: void }
  'push:newTopic': { args: []; result: string }
}

/** Main -> renderer push events. */
export interface IpcEvents {
  'data:changed': { scopes: DataScope[] }
  /** New Claude Code events arrived for these sessions. */
  'cc:changed': { sessionIds: string[] }
}

export type IpcChannel = keyof IpcContract
export type IpcArgs<C extends IpcChannel> = IpcContract[C]['args']
export type IpcResult<C extends IpcChannel> = IpcContract[C]['result']
export type IpcEventName = keyof IpcEvents

/** Errors crossing the IPC boundary are wrapped so the renderer gets a clean message. */
export type IpcResponse<T> = { ok: true; data: T } | { ok: false; error: string }

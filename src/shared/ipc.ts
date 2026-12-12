import type { AppInfo, Project, ProjectSummary } from './types'
import type { CreateProjectInput } from './schemas'

/**
 * Single source of truth for renderer -> main calls.
 * Every channel maps to its argument tuple and its resolved result.
 */
export interface IpcContract {
  'app:getInfo': { args: []; result: AppInfo }
  'projects:list': { args: []; result: ProjectSummary[] }
  'projects:create': { args: [input: CreateProjectInput]; result: Project }
}

export type IpcChannel = keyof IpcContract
export type IpcArgs<C extends IpcChannel> = IpcContract[C]['args']
export type IpcResult<C extends IpcChannel> = IpcContract[C]['result']

/** Errors crossing the IPC boundary are wrapped so the renderer gets a clean message. */
export type IpcResponse<T> = { ok: true; data: T } | { ok: false; error: string }

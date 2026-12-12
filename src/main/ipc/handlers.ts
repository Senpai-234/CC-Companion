import { ipcMain } from 'electron'
import { ZodError } from 'zod'
import type { IpcArgs, IpcChannel, IpcResponse, IpcResult } from '@shared/ipc'
import type { AppInfo, DataScope, TaskDialogOptions } from '@shared/types'
import type { ProjectRepository } from '../db/repositories/projectRepository'
import type { TagRepository, TaskRepository } from '../db/repositories/taskRepository'
import { broadcast } from './broadcast'

export interface IpcDeps {
  projects: ProjectRepository
  tasks: TaskRepository
  tags: TagRepository
  getAppInfo: () => AppInfo
  pickFolder: () => Promise<string | null>
  openTaskDialog: (options: TaskDialogOptions) => void
}

function toErrorMessage(err: unknown): string {
  if (err instanceof ZodError) return err.issues.map((i) => i.message).join(', ')
  if (err instanceof Error) return err.message
  return String(err)
}

/** Registers a handler whose signature is checked against the shared IPC contract. */
function handle<C extends IpcChannel>(
  channel: C,
  fn: (...args: IpcArgs<C>) => IpcResult<C> | Promise<IpcResult<C>>
): void {
  ipcMain.handle(channel, async (_event, ...args): Promise<IpcResponse<IpcResult<C>>> => {
    try {
      return { ok: true, data: await fn(...(args as IpcArgs<C>)) }
    } catch (err) {
      console.error(`[ipc] ${channel} failed:`, err)
      return { ok: false, error: toErrorMessage(err) }
    }
  })
}

/** Runs a mutation and tells every window which data changed. */
function mutating<T>(scopes: DataScope[], fn: () => T): T {
  const result = fn()
  broadcast('data:changed', { scopes })
  return result
}

const TASK_SCOPES: DataScope[] = ['tasks', 'tags', 'projects']

export function registerIpcHandlers(deps: IpcDeps): void {
  handle('app:getInfo', () => deps.getAppInfo())

  handle('projects:list', () => deps.projects.list())
  handle('projects:create', (input) => mutating(['projects'], () => deps.projects.create(input, 'manual')))
  handle('projects:pickFolder', () => deps.pickFolder())

  handle('tasks:list', (filter) => deps.tasks.list(filter))
  handle('tasks:get', (id) => deps.tasks.get(id))
  handle('tasks:create', (input) => mutating(TASK_SCOPES, () => deps.tasks.create(input)))
  handle('tasks:update', (id, patch) => mutating(TASK_SCOPES, () => deps.tasks.update(id, patch)))
  handle('tasks:move', (id, move) => mutating(TASK_SCOPES, () => deps.tasks.move(id, move)))
  handle('tasks:delete', (id) => mutating(TASK_SCOPES, () => deps.tasks.delete(id)))

  handle('tags:list', () => deps.tags.list())

  handle('taskDialog:open', (options) => deps.openTaskDialog(options))
}

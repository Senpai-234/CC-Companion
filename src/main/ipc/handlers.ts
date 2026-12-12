import { ipcMain } from 'electron'
import { ZodError } from 'zod'
import type { IpcArgs, IpcChannel, IpcResponse, IpcResult } from '@shared/ipc'
import type { AppInfo } from '@shared/types'
import type { ProjectRepository } from '../db/repositories/projectRepository'

export interface IpcDeps {
  projects: ProjectRepository
  getAppInfo: () => AppInfo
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

export function registerIpcHandlers(deps: IpcDeps): void {
  handle('app:getInfo', () => deps.getAppInfo())
  handle('projects:list', () => deps.projects.list())
  handle('projects:create', (input) => deps.projects.create(input, 'manual'))
}

import { contextBridge, ipcRenderer } from 'electron'
import type { CompanionApi } from '@shared/api'
import type { IpcArgs, IpcChannel, IpcResponse, IpcResult } from '@shared/ipc'

async function invoke<C extends IpcChannel>(channel: C, ...args: IpcArgs<C>): Promise<IpcResult<C>> {
  const response = (await ipcRenderer.invoke(channel, ...args)) as IpcResponse<IpcResult<C>>
  if (!response.ok) throw new Error(response.error)
  return response.data
}

const api: CompanionApi = {
  app: {
    getInfo: () => invoke('app:getInfo')
  },
  projects: {
    list: () => invoke('projects:list'),
    create: (input) => invoke('projects:create', input)
  }
}

contextBridge.exposeInMainWorld('api', api)

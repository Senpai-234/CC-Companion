import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { CompanionApi } from '@shared/api'
import type { IpcArgs, IpcChannel, IpcEventName, IpcEvents, IpcResponse, IpcResult } from '@shared/ipc'

async function invoke<C extends IpcChannel>(channel: C, ...args: IpcArgs<C>): Promise<IpcResult<C>> {
  const response = (await ipcRenderer.invoke(channel, ...args)) as IpcResponse<IpcResult<C>>
  if (!response.ok) throw new Error(response.error)
  return response.data
}

const EVENTS: readonly IpcEventName[] = ['data:changed', 'cc:changed']

const api: CompanionApi = {
  app: {
    getInfo: () => invoke('app:getInfo')
  },
  projects: {
    list: () => invoke('projects:list'),
    create: (input) => invoke('projects:create', input),
    pickFolder: () => invoke('projects:pickFolder')
  },
  tasks: {
    list: (filter) => invoke('tasks:list', filter),
    get: (id) => invoke('tasks:get', id),
    create: (input) => invoke('tasks:create', input),
    update: (id, patch) => invoke('tasks:update', id, patch),
    move: (id, move) => invoke('tasks:move', id, move),
    delete: (id) => invoke('tasks:delete', id)
  },
  tags: {
    list: () => invoke('tags:list')
  },
  taskDialog: {
    open: (options) => invoke('taskDialog:open', options)
  },
  cc: {
    sessions: () => invoke('cc:sessions'),
    timeline: (sessionId, limit) => invoke('cc:timeline', sessionId, limit),
    serverInfo: () => invoke('cc:serverInfo')
  },
  hooks: {
    status: () => invoke('hooks:status'),
    install: (options) => invoke('hooks:install', options),
    uninstall: () => invoke('hooks:uninstall'),
    test: () => invoke('hooks:test')
  },
  push: {
    get: () => invoke('push:get'),
    save: (settings) => invoke('push:save', settings),
    test: (settings) => invoke('push:test', settings),
    newTopic: () => invoke('push:newTopic')
  },
  on: (event, listener) => {
    if (!EVENTS.includes(event)) throw new Error(`Unknown event: ${event}`)
    const wrapped = (_e: IpcRendererEvent, payload: IpcEvents[typeof event]) => listener(payload)
    ipcRenderer.on(event, wrapped)
    return () => {
      ipcRenderer.removeListener(event, wrapped)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)

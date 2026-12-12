import type { IpcContract, IpcEventName, IpcEvents } from './ipc'

type Invoker<C extends keyof IpcContract> = (
  ...args: IpcContract[C]['args']
) => Promise<IpcContract[C]['result']>

/** Shape of `window.api`, exposed by the preload script. */
export interface CompanionApi {
  app: {
    getInfo: Invoker<'app:getInfo'>
  }
  projects: {
    list: Invoker<'projects:list'>
    create: Invoker<'projects:create'>
    pickFolder: Invoker<'projects:pickFolder'>
  }
  tasks: {
    list: Invoker<'tasks:list'>
    get: Invoker<'tasks:get'>
    create: Invoker<'tasks:create'>
    update: Invoker<'tasks:update'>
    move: Invoker<'tasks:move'>
    delete: Invoker<'tasks:delete'>
  }
  tags: {
    list: Invoker<'tags:list'>
  }
  taskDialog: {
    open: Invoker<'taskDialog:open'>
  }
  cc: {
    sessions: Invoker<'cc:sessions'>
    timeline: Invoker<'cc:timeline'>
    serverInfo: Invoker<'cc:serverInfo'>
  }
  hooks: {
    status: Invoker<'hooks:status'>
    install: Invoker<'hooks:install'>
    uninstall: Invoker<'hooks:uninstall'>
    test: Invoker<'hooks:test'>
  }
  push: {
    get: Invoker<'push:get'>
    save: Invoker<'push:save'>
    test: Invoker<'push:test'>
    newTopic: Invoker<'push:newTopic'>
  }
  /** Subscribes to a main-process event; returns the unsubscribe function. */
  on: <E extends IpcEventName>(event: E, listener: (payload: IpcEvents[E]) => void) => () => void
}

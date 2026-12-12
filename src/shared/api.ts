import type { IpcContract } from './ipc'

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
  }
}

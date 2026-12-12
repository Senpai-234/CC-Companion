import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { APP_DATA_DIR_NAME, DEV_DATA_DIR_NAME, DB_FILE_NAME } from '@shared/constants'

/**
 * Points Electron's userData at %APPDATA%\CCCompanion (packaged) or
 * %APPDATA%\CCCompanion-dev (development). Must run before `app.ready`.
 */
export function configureDataDir(): string {
  const dirName = app.isPackaged ? APP_DATA_DIR_NAME : DEV_DATA_DIR_NAME
  const dataDir = join(app.getPath('appData'), dirName)
  mkdirSync(dataDir, { recursive: true })
  app.setPath('userData', dataDir)
  return dataDir
}

export function databaseFile(dataDir: string): string {
  return join(dataDir, DB_FILE_NAME)
}

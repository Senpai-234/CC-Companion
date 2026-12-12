import { app, BrowserWindow, dialog } from 'electron'
import { APP_USER_MODEL_ID } from '@shared/constants'
import { openDatabase, type Db } from './db/database'
import { getSchemaVersion } from './db/migrations'
import { createProjectRepository } from './db/repositories/projectRepository'
import { createTagRepository, createTaskRepository } from './db/repositories/taskRepository'
import { registerIpcHandlers } from './ipc/handlers'
import { configureDataDir, databaseFile } from './paths'
import { createMainWindow } from './windows/mainWindow'
import { openTaskDialog } from './windows/taskDialog'

const dataDir = configureDataDir()
let mainWindow: BrowserWindow | null = null
let db: Db | null = null

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showMainWindow())

  // Required on Windows for toast notifications (milestone 7).
  app.setAppUserModelId(APP_USER_MODEL_ID)

  void app.whenReady().then(() => {
    try {
      db = openDatabase(databaseFile(dataDir))
    } catch (err) {
      dialog.showErrorBox(
        'CC Companion – Datenbankfehler',
        `Die Datenbank konnte nicht geöffnet werden:\n${err instanceof Error ? err.message : String(err)}`
      )
      app.quit()
      return
    }
    const database = db

    registerIpcHandlers({
      projects: createProjectRepository(database),
      tasks: createTaskRepository(database),
      tags: createTagRepository(database),
      pickFolder: async () => {
        const options: Electron.OpenDialogOptions = {
          title: 'Projektordner wählen',
          properties: ['openDirectory']
        }
        const owner = BrowserWindow.getFocusedWindow() ?? mainWindow
        const result = owner
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
        return result.canceled ? null : (result.filePaths[0] ?? null)
      },
      openTaskDialog: (options) => openTaskDialog(mainWindow, options),
      getAppInfo: () => ({
        version: app.getVersion(),
        isDev: !app.isPackaged,
        dataDir,
        schemaVersion: getSchemaVersion(database)
      })
    })

    showMainWindow()
  })

  // Milestone 5 replaces this with "close = minimize to tray".
  app.on('window-all-closed', () => app.quit())

  app.on('will-quit', () => {
    db?.close()
    db = null
  })
}

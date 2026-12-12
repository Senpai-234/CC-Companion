import { app, BrowserWindow, dialog, powerMonitor } from 'electron'
import { APP_USER_MODEL_ID } from '@shared/constants'
import { openDatabase, type Db } from './db/database'
import { getSchemaVersion } from './db/migrations'
import { createCcRepository } from './db/repositories/ccRepository'
import { createProjectRepository } from './db/repositories/projectRepository'
import { createSettingsRepository } from './db/repositories/settingsRepository'
import { createTagRepository, createTaskRepository } from './db/repositories/taskRepository'
import { drainQueue } from './events/eventQueue'
import { startEventServer, type RunningEventServer } from './events/eventServer'
import { createEventHub } from './events/eventHub'
import { loadOrCreateToken, writeHookConfig } from './events/hookConfig'
import { resolveGitRoot } from './events/gitRoot'
import { runConnectionTest } from './hooks/connectionTest'
import { createHookInstaller } from './hooks/installer'
import hookSource from './hooks/hook.cjs?raw'
import { registerIpcHandlers } from './ipc/handlers'
import { createPushNotifier } from './notifications/pushNotifier'
import { createPushService } from './notifications/pushService'
import { configureDataDir, databaseFile } from './paths'
import { createMainWindow } from './windows/mainWindow'
import { openTaskDialog } from './windows/taskDialog'

const dataDir = configureDataDir()
let mainWindow: BrowserWindow | null = null
let db: Db | null = null
let eventServer: RunningEventServer | null = null
let eventServerError: string | null = null
const PRUNE_INTERVAL_MS = 6 * 60 * 60_000
/** "Not at the PC": locked, or no input for 2 minutes (spec 8.1). */
const AWAY_IDLE_SECONDS = 120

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

  // Required on Windows for toast notifications (milestone 8).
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
    const projects = createProjectRepository(database)
    const cc = createCcRepository(database, projects, { repoRoot: resolveGitRoot })
    const installer = createHookInstaller({ dataDir, hookSource })
    const push = createPushService(createSettingsRepository(database))
    const notifier = createPushNotifier({
      getSettings: () => push.get(),
      getSession: (id) => cc.getSession(id),
      projectName: (id) => (id ? (projects.get(id)?.name ?? null) : null),
      isAway: () => powerMonitor.getSystemIdleState(AWAY_IDLE_SECONDS) !== 'active',
      send: (msg) => push.send(msg)
    })
    const hub = createEventHub(cc, (change) => notifier.onStatusChange(change))

    registerIpcHandlers({
      projects,
      cc,
      installer,
      push,
      testConnection: async () => {
        const nodePath = installer.status().nodePath
        if (!nodePath) return { ok: false, message: 'Claude Code ist noch nicht verbunden.', ms: 0 }
        return runConnectionTest(nodePath, installer.hookPath, dataDir)
      },
      getServerInfo: () => ({ port: eventServer?.port ?? null, error: eventServerError, configDir: dataDir }),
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
    void startClaudeCodeConnection(hub, cc)
  })

  // Milestone 6 replaces this with "close = minimize to tray".
  app.on('window-all-closed', () => app.quit())

  app.on('will-quit', () => {
    void eventServer?.close()
    db?.close()
    db = null
  })
}

/** Event server, hook config and queued events from while the app was closed (spec 5). */
async function startClaudeCodeConnection(
  hub: ReturnType<typeof createEventHub>,
  cc: ReturnType<typeof createCcRepository>
): Promise<void> {
  const token = loadOrCreateToken(dataDir)
  try {
    eventServer = await startEventServer({ token, onEvent: (e) => hub.handle(e) })
    writeHookConfig(dataDir, { port: eventServer.port, token })
    eventServerError = null
  } catch (err) {
    eventServerError = err instanceof Error ? err.message : String(err)
    console.error('[events] server failed to start:', err)
  }
  hub.handleMany(drainQueue(dataDir))
  try {
    cc.prune()
  } catch (err) {
    console.error('[events] prune failed:', err)
  }
  setInterval(() => {
    try {
      cc.prune()
    } catch (err) {
      console.error('[events] prune failed:', err)
    }
  }, PRUNE_INTERVAL_MS).unref()
}

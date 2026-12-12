import { BrowserWindow } from 'electron'
import type { TaskDialogOptions } from '@shared/types'
import { loadRenderer, lockDownNavigation, SECURE_WEB_PREFERENCES } from './loadRenderer'

let dialog: BrowserWindow | null = null

/**
 * Opens the "Neue Aufgabe" / edit dialog as a modal window (spec 7.3).
 * Only one dialog exists at a time; a second request focuses the open one.
 */
export function openTaskDialog(parent: BrowserWindow | null, options: TaskDialogOptions): void {
  if (dialog && !dialog.isDestroyed()) {
    dialog.focus()
    return
  }
  const params = new URLSearchParams()
  if (options.taskId) params.set('taskId', options.taskId)
  if (options.projectId) params.set('projectId', options.projectId)

  const parentUsable = parent && !parent.isDestroyed() && parent.isVisible()
  dialog = new BrowserWindow({
    width: 580,
    height: 640,
    minWidth: 460,
    minHeight: 480,
    parent: parentUsable ? parent : undefined,
    modal: Boolean(parentUsable),
    show: false,
    backgroundColor: '#FFFFFF',
    title: options.taskId ? 'Aufgabe bearbeiten' : 'Neue Aufgabe',
    autoHideMenuBar: true,
    minimizable: false,
    maximizable: false,
    webPreferences: { ...SECURE_WEB_PREFERENCES }
  })
  const win = dialog
  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    if (dialog === win) dialog = null
  })
  lockDownNavigation(win)
  loadRenderer(win, `/task-dialog?${params.toString()}`)
}

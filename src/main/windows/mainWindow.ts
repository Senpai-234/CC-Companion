import { BrowserWindow } from 'electron'
import { loadRenderer, lockDownNavigation, SECURE_WEB_PREFERENCES } from './loadRenderer'

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 820,
    minHeight: 520,
    show: false,
    backgroundColor: '#FFFFFF',
    title: 'CC Companion',
    autoHideMenuBar: true,
    webPreferences: { ...SECURE_WEB_PREFERENCES }
  })
  win.once('ready-to-show', () => win.show())
  lockDownNavigation(win)
  loadRenderer(win)
  return win
}

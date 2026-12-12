import { useEffect } from 'react'
import { Sidebar } from './components/Sidebar'
import { MainContent } from './components/MainContent'
import { SettingsView } from './components/settings/SettingsView'
import { useAppStore } from './store/appStore'

export function App() {
  const init = useAppStore((s) => s.init)
  const refresh = useAppStore((s) => s.refresh)
  const refreshSessions = useAppStore((s) => s.refreshSessions)
  const loadError = useAppStore((s) => s.loadError)
  const mainView = useAppStore((s) => s.mainView)

  useEffect(() => {
    void init()
    const offData = window.api.on('data:changed', ({ scopes }) => void refresh(scopes))
    const offCc = window.api.on('cc:changed', () => void refreshSessions())
    return () => {
      offData()
      offCc()
    }
  }, [init, refresh, refreshSessions])

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col">
        {loadError ? (
          <div className="m-8 rounded-card border border-status-error/40 bg-status-error/5 p-4 text-status-error">
            Daten konnten nicht geladen werden: {loadError}
          </div>
        ) : mainView === 'settings' ? (
          <>
            <header className="border-b border-border px-8 pt-6 pb-4">
              <h1 className="text-xl font-semibold">Einstellungen</h1>
            </header>
            <SettingsView />
          </>
        ) : (
          <MainContent />
        )}
      </main>
    </div>
  )
}

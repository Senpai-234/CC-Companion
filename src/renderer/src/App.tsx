import { useEffect } from 'react'
import { Sidebar } from './components/Sidebar'
import { MainContent } from './components/MainContent'
import { useAppStore } from './store/appStore'

export function App() {
  const init = useAppStore((s) => s.init)
  const refresh = useAppStore((s) => s.refresh)
  const loadError = useAppStore((s) => s.loadError)

  useEffect(() => {
    void init()
    return window.api.on('data:changed', ({ scopes }) => void refresh(scopes))
  }, [init, refresh])

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col">
        {loadError ? (
          <div className="m-8 rounded-card border border-status-error/40 bg-status-error/5 p-4 text-status-error">
            Daten konnten nicht geladen werden: {loadError}
          </div>
        ) : (
          <MainContent />
        )}
      </main>
    </div>
  )
}

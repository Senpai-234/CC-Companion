import { Lock, Plus, Terminal } from 'lucide-react'
import { useAppStore, type ContentTab } from '../store/appStore'
import { EmptyState } from './EmptyState'
import { IdeasView } from './ideas/IdeasView'

const TABS: { id: ContentTab; label: string; icon: React.ReactNode }[] = [
  { id: 'ideas', label: 'Meine Ideen', icon: <Lock className="size-3.5" /> },
  { id: 'claude', label: 'Claude Code', icon: <Terminal className="size-3.5" /> }
]

export function MainContent() {
  const projects = useAppStore((s) => s.projects)
  const selectedProjectId = useAppStore((s) => s.selectedProjectId)
  const activeTab = useAppStore((s) => s.activeTab)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const appInfo = useAppStore((s) => s.appInfo)

  const project = projects.find((p) => p.id === selectedProjectId) ?? null
  const heading = project?.name ?? 'Alle Projekte'

  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b border-border px-8 pt-6 pb-0">
        <div className="min-w-0 pb-3">
          <h1 className="truncate text-xl font-semibold">{heading}</h1>
          <p className="truncate text-xs text-muted">
            {project ? (project.path ?? 'Reines Ideen-Projekt') : projects.length === 1 ? "1 Projekt" : `${projects.length} Projekte`}
          </p>
        </div>
        {activeTab === 'ideas' && (
          <button
            type="button"
            onClick={() => void window.api.taskDialog.open({ projectId: selectedProjectId })}
            title="Neue Aufgabe"
            className="mb-3 flex size-9 items-center justify-center rounded-ui bg-accent text-white transition-colors duration-150 hover:bg-accent-hover"
          >
            <Plus className="size-5" />
          </button>
        )}
      </header>

      <div className="flex gap-1 border-b border-border px-6">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 transition-colors duration-150 ${
              activeTab === tab.id ? 'border-accent text-text' : 'border-transparent text-muted hover:text-text'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      <section className="flex min-h-0 flex-1 flex-col">
        {activeTab === 'ideas' ? (
          <IdeasView />
        ) : (
          <div className="overflow-y-auto px-8 py-6">
            <EmptyState
              title="Noch keine Claude-Code-Sessions."
              text="Status und Aktivität erscheinen hier, sobald die Hooks verbunden sind (Meilenstein 3 und 4). Nur lokale Sessions werden erfasst."
            />
          </div>
        )}
      </section>

      {appInfo?.isDev && (
        <footer className="border-t border-border px-8 py-1.5 text-[11px] text-muted">
          Entwicklungsmodus · Daten: {appInfo.dataDir} · Schema v{appInfo.schemaVersion}
        </footer>
      )}
    </>
  )
}

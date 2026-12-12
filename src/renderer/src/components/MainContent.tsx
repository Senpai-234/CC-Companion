import { Lock, Plus, Terminal } from 'lucide-react'
import { useAppStore, type ContentTab } from '../store/appStore'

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
            {project ? (project.path ?? 'Reines Ideen-Projekt') : `${projects.length} Projekte`}
          </p>
        </div>
        {activeTab === 'ideas' && (
          <button
            type="button"
            disabled
            title="Kommt mit Meilenstein 2"
            className="mb-3 flex size-9 items-center justify-center rounded-ui bg-accent text-white disabled:opacity-40"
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

      <section className="flex-1 overflow-y-auto px-8 py-6">
        {activeTab === 'ideas' ? (
          <EmptyState
            title="Hier landen deine privaten Ideen und To-dos."
            text="Nur für dich: Claude Code sieht diese Daten nie. Das Erfassen kommt mit Meilenstein 2."
          />
        ) : (
          <EmptyState
            title="Noch keine Claude-Code-Sessions."
            text="Status und Aktivität erscheinen hier, sobald die Hooks verbunden sind (Meilenstein 3 und 4). Nur lokale Sessions werden erfasst."
          />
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

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-card border border-dashed border-border p-8 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1.5 text-muted">{text}</p>
    </div>
  )
}

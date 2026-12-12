import { useState, type FormEvent } from 'react'
import { FolderKanban, FolderOpen, Layers, Plus, Settings, X } from 'lucide-react'
import { folderName } from '@shared/paths'
import { useAppStore } from '../store/appStore'
import { StatusDot } from './StatusDot'
import { projectStatus } from '@shared/projectStatus'
import { useNow } from '../hooks/useNow'

export function Sidebar() {
  const projects = useAppStore((s) => s.projects)
  const selectedProjectId = useAppStore((s) => s.selectedProjectId)
  const mainView = useAppStore((s) => s.mainView)
  const setMainView = useAppStore((s) => s.setMainView)
  const selectProject = useAppStore((s) => s.selectProject)
  const sessions = useAppStore((s) => s.ccSessions)
  const now = useNow()
  const totalOpen = projects.reduce((sum, p) => sum + p.openTaskCount, 0)

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-surface">
      <div className="px-4 pt-5 pb-3 text-xs font-semibold tracking-wide text-muted uppercase">CC Companion</div>

      <nav className="flex-1 overflow-y-auto px-2">
        <SidebarItem
          active={mainView === 'projects' && selectedProjectId === null}
          onClick={() => selectProject(null)}
          icon={<Layers className="size-4 text-muted" />}
          label="Alle Projekte"
          count={totalOpen}
        />
        <div className="my-2 border-t border-border" />
        {projects.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted">
            Noch keine Projekte. Lege eins an oder verbinde später Claude Code.
          </p>
        )}
        {projects.map((p) => (
          <SidebarItem
            key={p.id}
            active={mainView === 'projects' && selectedProjectId === p.id}
            onClick={() => selectProject(p.id)}
            icon={<StatusDot status={projectStatus(sessions, p.id, now)} />}
            label={p.name}
            count={p.openTaskCount}
            title={p.path ?? 'Reines Ideen-Projekt'}
          />
        ))}
      </nav>

      <NewProjectForm />
      <div className="p-2 pt-0">
        <SidebarItem
          active={mainView === 'settings'}
          onClick={() => setMainView('settings')}
          icon={<Settings className="size-4 text-muted" />}
          label="Einstellungen"
          count={0}
        />
      </div>
    </aside>
  )
}

interface SidebarItemProps {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
  count: number
  title?: string
}

function SidebarItem({ active, onClick, icon, label, count, title }: SidebarItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`flex w-full items-center gap-2.5 rounded-ui px-3 py-2 text-left transition-colors duration-150 ${
        active ? 'bg-bg text-text ring-1 ring-border' : 'text-text/80 hover:bg-bg/70'
      }`}
    >
      <span className="flex w-4 justify-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count > 0 && <span className="text-xs text-muted tabular-nums">{count}</span>}
    </button>
  )
}

function NewProjectForm() {
  const createProject = useAppStore((s) => s.createProject)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [path, setPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    setOpen(false)
    setName('')
    setPath(null)
    setError(null)
  }

  const pickFolder = async () => {
    const folder = await window.api.projects.pickFolder()
    if (!folder) return
    setPath(folder)
    if (!name.trim()) setName(folderName(folder))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await createProject({ name, path })
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  if (!open) {
    return (
      <div className="border-t border-border p-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex w-full items-center gap-2 rounded-ui px-3 py-2 text-muted transition-colors duration-150 hover:bg-bg/70 hover:text-text"
        >
          <Plus className="size-4" />
          Projekt
        </button>
      </div>
    )
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => e.key === 'Escape' && close()}
      className="space-y-2 border-t border-border p-3"
    >
      <label className="flex items-center gap-2 text-xs font-medium text-muted">
        <FolderKanban className="size-3.5" /> Neues Projekt
      </label>
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name"
        className="w-full rounded-ui border border-border bg-bg px-2.5 py-1.5 outline-none focus:border-accent"
      />
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={pickFolder}
          title={path ?? undefined}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-ui border border-border bg-bg px-2.5 py-1.5 text-left text-xs text-muted hover:text-text"
        >
          <FolderOpen className="size-3.5 shrink-0" />
          <span className="truncate">{path ?? 'Ordner wählen (optional)'}</span>
        </button>
        {path && (
          <button
            type="button"
            onClick={() => setPath(null)}
            title="Ordner entfernen"
            className="rounded-ui p-1 text-muted hover:text-text"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {error && <p className="text-xs text-status-error">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className="rounded-ui px-2.5 py-1 text-muted hover:text-text">
          Abbrechen
        </button>
        <button
          type="submit"
          disabled={!name.trim()}
          className="rounded-ui bg-accent px-2.5 py-1 text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-40"
        >
          Anlegen
        </button>
      </div>
    </form>
  )
}

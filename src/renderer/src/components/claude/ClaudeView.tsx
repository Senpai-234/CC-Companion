import { useEffect, useState } from 'react'
import { Info } from 'lucide-react'
import type { EventServerInfo, HookConnectionStatus } from '@shared/types'
import { useAppStore } from '../../store/appStore'
import { useNow } from '../../hooks/useNow'
import { EmptyState } from '../EmptyState'
import { SessionCard } from './SessionCard'

/** Read-only view of Claude Code sessions (spec 7.2, tab "Claude Code"). */
export function ClaudeView() {
  const sessions = useAppStore((s) => s.ccSessions)
  const selectedProjectId = useAppStore((s) => s.selectedProjectId)
  const projects = useAppStore((s) => s.projects)
  const now = useNow(15_000)
  const setMainView = useAppStore((s) => s.setMainView)
  const [server, setServer] = useState<EventServerInfo | null>(null)
  const [hooks, setHooks] = useState<HookConnectionStatus | null>(null)

  useEffect(() => {
    void window.api.cc.serverInfo().then(setServer)
    void window.api.hooks.status().then(setHooks)
  }, [])

  const visible = sessions.filter((s) => selectedProjectId === null || s.projectId === selectedProjectId)
  const active = visible.filter((s) => s.status !== 'ended')
  const ended = visible.filter((s) => s.status === 'ended')
  const projectName = (id: string | null) => projects.find((p) => p.id === id)?.name ?? null

  return (
    <div className="flex-1 overflow-y-auto px-8 py-5">
      {visible.length === 0 ? (
        <EmptyState
          title="Keine aktiven Claude-Code-Sessions."
          text="Sobald Claude Code in einem Projekt arbeitet, erscheinen hier Status und Aktivität."
        >
          {hooks && !hooks.connected && (
            <button
              type="button"
              onClick={() => setMainView('settings')}
              className="mt-4 rounded-ui bg-accent px-3 py-1.5 text-sm text-white hover:bg-accent-hover"
            >
              Claude Code verbinden
            </button>
          )}
          <ServerHint server={server} />
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {active.map((s) => (
            <SessionCard key={s.sessionId} session={s} now={now} projectName={selectedProjectId ? null : projectName(s.projectId)} />
          ))}
          {ended.length > 0 && (
            <>
              <div className="pt-2 text-xs font-semibold tracking-wide text-muted uppercase">Kürzlich beendet</div>
              {ended.map((s) => (
                <SessionCard
                  key={s.sessionId}
                  session={s}
                  now={now}
                  projectName={selectedProjectId ? null : projectName(s.projectId)}
                />
              ))}
            </>
          )}
          <ServerHint server={server} />
        </div>
      )}
    </div>
  )
}

function ServerHint({ server }: { server: EventServerInfo | null }) {
  if (!server) return null
  return (
    <p className="mt-4 flex items-start justify-center gap-1.5 text-xs text-muted">
      <Info className="mt-px size-3.5 shrink-0" />
      <span>
        {server.port
          ? `Empfang aktiv (Port ${server.port}). Nur lokale Sessions werden erfasst, Cloud-Sessions auf claude.ai erscheinen hier nicht.`
          : `Empfang gestört: ${server.error ?? 'unbekannter Fehler'}`}
      </span>
    </p>
  )
}

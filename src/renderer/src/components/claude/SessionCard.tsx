import { useEffect, useState } from 'react'
import { AlertTriangle, Bot, CheckCircle2, Hand, Info, MessageSquare, Wrench } from 'lucide-react'
import { SESSION_STATUS_LABELS } from '@shared/ccEvents'
import type { TimelineEntry } from '@shared/ccTimeline'
import { minutesSince, relativeTime } from '@shared/projectStatus'
import { displayStatus } from '@shared/statusMachine'
import type { CcSession } from '@shared/types'
import { StatusDot } from '../StatusDot'

const SHORT = 8
const LONG = 60

function statusText(session: CcSession, now: number): string {
  const status = displayStatus(session, now)
  switch (status) {
    case 'working':
      if (session.openToolName && session.openToolSince) {
        const min = minutesSince(session.openToolSince, now)
        return min >= 1 ? `${session.openToolName} läuft seit ${min} min` : `Arbeitet … (${session.openToolName})`
      }
      return 'Arbeitet …'
    case 'error':
      return `Fehler: ${session.statusDetail ?? 'unbekannt'}`
    default:
      return SESSION_STATUS_LABELS[status]
  }
}

function folder(path: string | null): string | null {
  return path ? (path.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? path) : null
}

export function SessionCard({ session, now, projectName }: { session: CcSession; now: number; projectName: string | null }) {
  const [expanded, setExpanded] = useState(false)
  const [timeline, setTimeline] = useState<TimelineEntry[]>([])
  const status = displayStatus(session, now)
  const ended = status === 'ended'

  useEffect(() => {
    let cancelled = false
    void window.api.cc.timeline(session.sessionId, expanded ? LONG : SHORT).then((t) => {
      if (!cancelled) setTimeline(t)
    })
    return () => {
      cancelled = true
    }
  }, [session.sessionId, session.lastEventAt, expanded])

  // Only mention the working folder when Claude Code has moved away from the start folder.
  const cwd = folder(session.lastCwd)
  const showCwd = cwd && session.lastCwd !== session.projectDir && cwd !== folder(session.projectDir)
  const meta = [projectName, session.title, session.model, showCwd ? `in ${cwd}` : null].filter(Boolean).join(' · ')
  const doneTodos = session.todos.filter((t) => t.status === 'completed').length

  return (
    <article className={`rounded-card border border-border ${ended ? 'opacity-60' : ''}`}>
      <header className="flex items-start gap-3 px-4 pt-3.5 pb-2">
        <span className="mt-1.5">
          <StatusDot status={status} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="font-medium">{statusText(session, now)}</span>
            {session.lastAction && !ended && status !== 'done' && (
              <span className="truncate text-xs text-muted">{session.lastAction}</span>
            )}
          </div>
          {meta && <div className="truncate text-xs text-muted">{meta}</div>}
        </div>
        <span className="shrink-0 text-xs text-muted" title={session.lastEventAt ?? undefined}>
          {relativeTime(session.lastEventAt, now)}
        </span>
      </header>

      {session.lastPrompt && (
        <p className="mx-4 mb-2 line-clamp-2 rounded-ui bg-surface px-3 py-2 text-xs text-text/80" title={session.lastPrompt}>
          {session.lastPrompt}
        </p>
      )}

      {session.todos.length > 0 && (
        <div className="mx-4 mb-3">
          <div className="mb-1 flex justify-between text-xs text-muted">
            <span>Aufgaben von Claude Code</span>
            <span className="tabular-nums">
              {doneTodos}/{session.todos.length} erledigt
            </span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-surface">
            <div className="h-full bg-status-done transition-[width] duration-150" style={{ width: `${(doneTodos / session.todos.length) * 100}%` }} />
          </div>
          <ul className="mt-1.5 space-y-0.5 text-xs">
            {session.todos.map((t) => (
              <li key={t.taskId} className={`flex gap-1.5 ${t.status === 'completed' ? 'text-muted line-through' : ''}`}>
                <span className={t.status === 'in_progress' ? 'text-status-working' : 'text-muted'}>
                  {t.status === 'completed' ? '✓' : t.status === 'in_progress' ? '▸' : '○'}
                </span>
                {t.subject ?? `Aufgabe ${t.taskId}`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {timeline.length > 0 && (
        <ol className="border-t border-border px-4 py-2">
          {timeline.map((e) => (
            <TimelineRow key={e.id} entry={e} />
          ))}
          {(timeline.length >= SHORT || expanded) && (
            <li>
              <button type="button" onClick={() => setExpanded((x) => !x)} className="mt-1 text-xs text-accent hover:underline">
                {expanded ? 'Weniger anzeigen' : 'Mehr anzeigen'}
              </button>
            </li>
          )}
        </ol>
      )}
    </article>
  )
}

const KIND_ICONS = {
  tool: Wrench,
  prompt: MessageSquare,
  wait: Hand,
  done: CheckCircle2,
  error: AlertTriangle,
  info: Info
} as const

const KIND_COLORS = {
  tool: 'text-muted',
  prompt: 'text-accent',
  wait: 'text-status-waiting',
  done: 'text-status-done',
  error: 'text-status-error',
  info: 'text-muted'
} as const

function TimelineRow({ entry }: { entry: TimelineEntry }) {
  const Icon = KIND_ICONS[entry.kind]
  const time = new Date(entry.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return (
    <li className="flex items-baseline gap-2 py-0.5 text-xs">
      <span className="w-14 shrink-0 text-muted tabular-nums">{time}</span>
      <Icon className={`size-3 shrink-0 translate-y-0.5 ${KIND_COLORS[entry.kind]}`} />
      {entry.subagent && (
        <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-surface px-1.5 text-[10px] text-muted ring-1 ring-border" title="Subagent">
          <Bot className="size-2.5" />
          {entry.subagent}
        </span>
      )}
      <span className="shrink-0">{entry.label}</span>
      {entry.detail && <span className="min-w-0 truncate text-muted">{entry.detail}</span>}
    </li>
  )
}

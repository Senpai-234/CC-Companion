import type { PushSettings } from '@shared/pushSettings'
import type { CcSession, SessionStatus } from '@shared/types'
import type { PushMessage } from './ntfy'

export const WAITING_DELAY_MS = 20_000

export interface StatusChange {
  sessionId: string
  from: SessionStatus | null
  to: SessionStatus
}

export interface PushNotifierDeps {
  getSettings: () => PushSettings
  getSession: (sessionId: string) => CcSession | null
  projectName: (projectId: string | null) => string | null
  /** True when the user is not at the PC (locked or idle). */
  isAway: () => boolean
  send: (msg: PushMessage) => Promise<void>
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
  log?: (msg: string, err?: unknown) => void
}

const WORK_STATES: (SessionStatus | null)[] = ['working', 'waiting', 'background', 'stale']

function label(session: CcSession | null, projectName: string | null): string {
  return projectName ?? session?.title ?? 'Claude Code'
}

/** Builds the phone message for a status, or null if this change should not notify. */
export function messageFor(
  change: StatusChange,
  session: CcSession | null,
  projectName: string | null,
  settings: PushSettings
): PushMessage | null {
  const name = label(session, projectName)
  switch (change.to) {
    case 'waiting':
      if (!settings.onWaiting) return null
      return {
        title: `${name}: Claude wartet auf dich`,
        message: session?.statusDetail ? `Braucht deine Eingabe (${session.statusDetail}).` : 'Braucht deine Eingabe.',
        priority: 4,
        tags: ['hand']
      }
    case 'done':
      // Only after real work, not e.g. right after a session start.
      if (!settings.onDone || !WORK_STATES.includes(change.from)) return null
      return {
        title: `${name}: Claude ist fertig`,
        message: session?.lastAction ? `Zuletzt: ${session.lastAction}` : 'Wartet auf deinen nächsten Prompt.',
        priority: 3,
        tags: ['white_check_mark']
      }
    case 'error':
      if (!settings.onError) return null
      return {
        title: `${name}: Fehler in Claude Code`,
        message: session?.statusDetail ? `Fehler: ${session.statusDetail}` : 'Die Session wurde mit einem Fehler beendet.',
        priority: 4,
        tags: ['warning']
      }
    default:
      return null
  }
}

/**
 * Decides when to push (spec 8.1): "waiting" only if it lasts ~20 s, never
 * twice for the same state, and by default only while the user is away.
 */
export function createPushNotifier(deps: PushNotifierDeps) {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  const log = deps.log ?? ((m, e) => console.error(`[push] ${m}`, e ?? ''))
  const waitingTimers = new Map<string, unknown>()
  const lastSent = new Map<string, SessionStatus>()

  const deliver = (change: StatusChange) => {
    const settings = deps.getSettings()
    if (!settings.enabled || !settings.topic) return
    const session = deps.getSession(change.sessionId)
    // The state may have moved on while we waited.
    if (session && session.status !== change.to) return
    if (lastSent.get(change.sessionId) === change.to) return
    if (settings.onlyWhenAway && !deps.isAway()) return
    const msg = messageFor(change, session, deps.projectName(session?.projectId ?? null), settings)
    if (!msg) return
    lastSent.set(change.sessionId, change.to)
    deps.send(msg).catch((err) => log('send failed', err))
  }

  return {
    onStatusChange(change: StatusChange): void {
      const pending = waitingTimers.get(change.sessionId)
      if (pending !== undefined) {
        clearTimer(pending)
        waitingTimers.delete(change.sessionId)
      }
      // Leaving a state re-arms it for the next time.
      if (lastSent.get(change.sessionId) !== change.to) lastSent.delete(change.sessionId)

      if (change.to === 'waiting') {
        waitingTimers.set(
          change.sessionId,
          setTimer(() => {
            waitingTimers.delete(change.sessionId)
            deliver(change)
          }, WAITING_DELAY_MS)
        )
        return
      }
      deliver(change)
    },

    dispose(): void {
      for (const h of waitingTimers.values()) clearTimer(h)
      waitingTimers.clear()
    }
  }
}

export type PushNotifier = ReturnType<typeof createPushNotifier>

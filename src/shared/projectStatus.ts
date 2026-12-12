import { STATUS_PRIORITY } from './ccEvents'
import { displayStatus } from './statusMachine'
import type { CcSession, SessionStatus } from './types'

/** The "loudest" status among a project's sessions that have not ended (spec 5.3). */
export function projectStatus(sessions: CcSession[], projectId: string | null, now: number): SessionStatus | null {
  let best: SessionStatus | null = null
  for (const s of sessions) {
    if (s.status === 'ended' || (projectId !== null && s.projectId !== projectId)) continue
    const status = displayStatus(s, now)
    if (best === null || STATUS_PRIORITY.indexOf(status) < STATUS_PRIORITY.indexOf(best)) best = status
  }
  return best
}

/** "gerade eben", "vor 3 min", "vor 2 h", "vor 4 Tagen" */
export function relativeTime(iso: string | null, now: number): string {
  if (!iso) return ''
  const sec = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (sec < 45) return 'gerade eben'
  const min = Math.round(sec / 60)
  if (min < 60) return `vor ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `vor ${h} h`
  const d = Math.round(h / 24)
  return d === 1 ? 'vor 1 Tag' : `vor ${d} Tagen`
}

/** Minutes since `iso`, at least 0. */
export function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
}

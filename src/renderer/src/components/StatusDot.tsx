import type { SessionStatus } from '@shared/types'

const COLORS: Record<SessionStatus, string> = {
  working: 'bg-status-working',
  background: 'bg-status-working/50',
  waiting: 'bg-status-waiting',
  done: 'bg-status-done',
  idle: 'bg-status-done/50',
  error: 'bg-status-error',
  interrupted: 'bg-status-stale',
  stale: 'bg-status-stale',
  ended: 'bg-border'
}

/** Small coloured dot for a Claude Code status; `null` means "no session". */
export function StatusDot({ status }: { status: SessionStatus | null }) {
  const color = status ? COLORS[status] : 'bg-transparent border border-border'
  return <span className={`inline-block size-2 shrink-0 rounded-full ${color}`} aria-hidden />
}

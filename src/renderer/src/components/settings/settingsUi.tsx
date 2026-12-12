import { Loader2 } from 'lucide-react'

export interface Notice {
  kind: 'ok' | 'error' | 'info'
  text: string
}

export function NoticeBox({ notice }: { notice: Notice }) {
  const styles = {
    ok: 'border-status-done/40 bg-status-done/5',
    error: 'border-status-error/40 bg-status-error/5 text-status-error',
    info: 'border-border bg-surface'
  }
  return <p className={`rounded-ui border px-3 py-2 text-xs whitespace-pre-line ${styles[notice.kind]}`}>{notice.text}</p>
}

export function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-surface px-1 py-px font-mono text-[11px] break-all select-text">{children}</code>
}

export function Button(props: {
  onClick: () => void
  busy: boolean
  disabled: boolean
  primary?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      className={`flex items-center gap-1.5 rounded-ui px-3 py-1.5 text-sm transition-colors duration-150 disabled:opacity-40 ${
        props.primary ? 'bg-accent text-white hover:bg-accent-hover' : 'border border-border hover:bg-surface'
      }`}
    >
      {props.busy ? <Loader2 className="size-4 animate-spin" /> : null}
      {props.children}
    </button>
  )
}

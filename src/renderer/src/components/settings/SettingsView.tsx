import { useEffect, useState } from 'react'
import { CheckCircle2, Link2, Link2Off, Loader2, ShieldCheck, Stethoscope, XCircle } from 'lucide-react'
import type { ConnectionTestResult, HookConnectionStatus } from '@shared/types'

type Busy = 'install' | 'uninstall' | 'test' | null

interface Notice {
  kind: 'ok' | 'error' | 'info'
  text: string
}

/** Settings page; for now the "Claude Code verbinden" section (spec 5.4). */
export function SettingsView() {
  const [status, setStatus] = useState<HookConnectionStatus | null>(null)
  const [addDenyRule, setAddDenyRule] = useState(true)
  const [busy, setBusy] = useState<Busy>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [test, setTest] = useState<ConnectionTestResult | null>(null)

  useEffect(() => {
    void window.api.hooks.status().then((s) => {
      setStatus(s)
      if (s.connected) setAddDenyRule(s.denyRuleActive)
    })
  }, [])

  const run = async (kind: Exclude<Busy, null>, fn: () => Promise<void>) => {
    setBusy(kind)
    setNotice(null)
    try {
      await fn()
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(null)
    }
  }

  const install = () =>
    run('install', async () => {
      const r = await window.api.hooks.install({ addDenyRule })
      setStatus(r.status)
      setTest(null)
      const parts = ['Claude Code ist verbunden. Neue Sessions erscheinen ab jetzt im Tab „Claude Code“.']
      if (r.backupPath) parts.push(`Backup der bisherigen Einstellungen: ${r.backupPath}`)
      if (r.hadComments) parts.push('Hinweis: Kommentare in settings.json konnten nicht übernommen werden; sie stehen im Backup.')
      setNotice({ kind: 'ok', text: parts.join('\n') })
      setTest(await window.api.hooks.test())
    })

  const uninstall = () =>
    run('uninstall', async () => {
      const r = await window.api.hooks.uninstall()
      setStatus(r.status)
      setTest(null)
      setNotice({
        kind: 'info',
        text: `Getrennt. Nur die Einträge von CC Companion wurden entfernt.${r.backupPath ? `\nBackup: ${r.backupPath}` : ''}`
      })
    })

  const runTest = () => run('test', async () => setTest(await window.api.hooks.test()))

  return (
    <div className="flex-1 overflow-y-auto px-8 py-6">
      <section className="max-w-2xl rounded-card border border-border">
        <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <h2 className="font-semibold">Claude Code verbinden</h2>
            <p className="text-xs text-muted">Damit die App den Live-Status deiner lokalen Claude-Code-Sessions anzeigt.</p>
          </div>
          <ConnectionBadge status={status} />
        </header>

        <div className="space-y-4 px-5 py-4">
          <p className="text-sm text-text/80">
            Beim Verbinden trägt die App ihre Hooks in <Code>{status?.settingsPath ?? '~/.claude/settings.json'}</Code> ein.
            Vorher wird ein Backup angelegt. Andere Einstellungen und fremde Hooks bleiben unverändert. Die Daten fließen nur
            von Claude Code zur App, nie zurück.
          </p>

          <label className="flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={addDenyRule}
              onChange={(e) => setAddDenyRule(e.target.checked)}
              className="mt-0.5 accent-accent"
            />
            <span>
              <span className="flex items-center gap-1.5 font-medium">
                <ShieldCheck className="size-4 text-muted" /> Claude Code das Lesen meiner App-Daten verbieten
              </span>
              <span className="block text-xs text-muted">
                Ergänzt die Regel <Code>{status?.denyRule ?? 'Read(…/CCCompanion/**)'}</Code>. Sie verhindert, dass Claude Code
                deine Ideen nebenbei liest. Ein harter Schutz ist sie nicht, Skripte von Claude Code erfasst sie nicht.
              </span>
            </span>
          </label>

          {status?.error && <NoticeBox notice={{ kind: 'error', text: status.error }} />}
          {notice && <NoticeBox notice={notice} />}
          {test && <NoticeBox notice={{ kind: test.ok ? 'ok' : 'error', text: test.message }} />}

          {status?.connected && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
              <dt className="text-muted">Node.js</dt>
              <dd className="truncate">
                <Code>{status.nodePath}</Code>
              </dd>
              <dt className="text-muted">Hook</dt>
              <dd className="truncate">
                <Code>{status.hookPath}</Code>
              </dd>
            </dl>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button primary onClick={install} busy={busy === 'install'} disabled={busy !== null || Boolean(status?.error)}>
              <Link2 className="size-4" />
              {status?.connected ? 'Erneut verbinden' : 'Verbinden'}
            </Button>
            <Button onClick={runTest} busy={busy === 'test'} disabled={busy !== null || !status?.connected}>
              <Stethoscope className="size-4" /> Verbindung testen
            </Button>
            <Button
              onClick={uninstall}
              busy={busy === 'uninstall'}
              disabled={busy !== null || !(status?.connected || status?.partial)}
            >
              <Link2Off className="size-4" /> Trennen
            </Button>
          </div>

          <p className="border-t border-border pt-3 text-xs text-muted">
            Erfasst werden nur Sessions auf diesem PC (Terminal, IDE, Desktop-App). Cloud-Sessions auf claude.ai/code lesen
            diese Einstellungen nicht und erscheinen deshalb nicht. Läuft die App nicht, sammelt der Hook die Events und
            die App liest sie beim nächsten Start ein. Bereits laufende Sessions erkennen neue Hooks erst nach einem Neustart
            von Claude Code.
          </p>
        </div>
      </section>
    </div>
  )
}

function ConnectionBadge({ status }: { status: HookConnectionStatus | null }) {
  if (!status) return null
  if (status.connected)
    return (
      <span className="flex items-center gap-1.5 text-xs text-status-done">
        <CheckCircle2 className="size-4" /> Verbunden
      </span>
    )
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted">
      <XCircle className="size-4" /> {status.partial ? 'Unvollständig' : 'Nicht verbunden'}
    </span>
  )
}

function NoticeBox({ notice }: { notice: Notice }) {
  const styles = {
    ok: 'border-status-done/40 bg-status-done/5',
    error: 'border-status-error/40 bg-status-error/5 text-status-error',
    info: 'border-border bg-surface'
  }
  return <p className={`rounded-ui border px-3 py-2 text-xs whitespace-pre-line ${styles[notice.kind]}`}>{notice.text}</p>
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-surface px-1 py-px font-mono text-[11px] break-all select-text">{children}</code>
}

function Button(props: {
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

import { useEffect, useState } from 'react'
import { Bell, Copy, RefreshCw, Save, Send } from 'lucide-react'
import { DEFAULT_NTFY_SERVER, pushSettingsSchema, type PushSettings } from '@shared/pushSettings'
import { Button, Code, NoticeBox, type Notice } from './settingsUi'

type Busy = 'save' | 'test' | 'topic' | null

/** "Benachrichtigungen aufs Handy" via ntfy (spec 8.1). */
export function PushSection() {
  const [saved, setSaved] = useState<PushSettings | null>(null)
  const [form, setForm] = useState<PushSettings | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    void window.api.push.get().then((s) => {
      setSaved(s)
      setForm(s)
    })
  }, [])

  if (!form) return null
  const dirty = JSON.stringify(form) !== JSON.stringify(saved)
  const set = <K extends keyof PushSettings>(key: K, value: PushSettings[K]) => setForm({ ...form, [key]: value })

  const validate = (): PushSettings | null => {
    const r = pushSettingsSchema.safeParse(form)
    if (r.success) return r.data
    setNotice({ kind: 'error', text: r.error.issues.map((i) => i.message).join('\n') })
    return null
  }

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

  const save = () =>
    run('save', async () => {
      const value = validate()
      if (!value) return
      const s = await window.api.push.save(value)
      setSaved(s)
      setForm(s)
      setNotice({ kind: 'ok', text: 'Gespeichert.' })
    })

  const test = () =>
    run('test', async () => {
      const value = validate()
      if (!value) return
      await window.api.push.test(value)
      setNotice({ kind: 'ok', text: 'Testnachricht gesendet. Sie sollte in wenigen Sekunden auf deinem Handy erscheinen.' })
    })

  const newTopic = () =>
    run('topic', async () => {
      set('topic', await window.api.push.newTopic())
      setNotice({
        kind: 'info',
        text: 'Neues Topic erzeugt. Speichern und in der ntfy-App neu abonnieren, das alte erhält dann nichts mehr.'
      })
    })

  const copyTopic = async () => {
    await navigator.clipboard.writeText(form.topic)
    setNotice({ kind: 'info', text: 'Topic in die Zwischenablage kopiert.' })
  }

  const isDefaultServer = form.server.replace(/\/+$/, '') === DEFAULT_NTFY_SERVER

  return (
    <section className="max-w-2xl rounded-card border border-border">
      <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
        <div>
          <h2 className="font-semibold">Benachrichtigungen aufs Handy</h2>
          <p className="text-xs text-muted">Push-Nachricht aufs iPhone oder iPad, wenn Claude fertig ist oder dich braucht.</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => set('enabled', e.target.checked)}
            className="accent-accent"
            aria-label="Push-Nachrichten aktivieren"
          />
          Aktiv
        </label>
      </header>

      <div className="space-y-4 px-5 py-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-text/80">
          <li>
            Installiere die kostenlose App <strong>ntfy</strong> aus dem App Store.
          </li>
          <li>
            Tippe in ntfy auf <strong>+</strong> und abonniere das Topic unten
            {isDefaultServer ? '.' : ' auf deinem Server (unter „Use another server“).'}
          </li>
          <li>Hake „Aktiv“ an, speichere und sende eine Testnachricht.</li>
        </ol>

        <Field label="Topic" hint="Das Topic ist dein Geheimnis: Wer es kennt, kann deine Nachrichten mitlesen. Nicht weitergeben.">
          <div className="flex gap-2">
            <input
              value={form.topic}
              onChange={(e) => set('topic', e.target.value)}
              className="min-w-0 flex-1 rounded-ui border border-border px-2.5 py-1.5 font-mono text-xs"
              spellCheck={false}
            />
            <IconButton title="Topic kopieren" onClick={() => void copyTopic()}>
              <Copy className="size-4" />
            </IconButton>
            <IconButton title="Neues Topic erzeugen" onClick={newTopic} disabled={busy !== null}>
              <RefreshCw className="size-4" />
            </IconButton>
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Server">
            <input
              value={form.server}
              onChange={(e) => set('server', e.target.value)}
              className="w-full rounded-ui border border-border px-2.5 py-1.5 text-sm"
              spellCheck={false}
            />
          </Field>
          <Field label="Zugangs-Token (optional)">
            <input
              type="password"
              value={form.token}
              onChange={(e) => set('token', e.target.value)}
              placeholder="nur bei geschütztem Server"
              className="w-full rounded-ui border border-border px-2.5 py-1.5 text-sm"
            />
          </Field>
        </div>

        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-xs font-medium text-muted">Benachrichtigen, wenn Claude …</legend>
          <Check checked={form.onWaiting} onChange={(v) => set('onWaiting', v)}>
            … auf dich wartet (nach ca. 20 Sekunden ohne Reaktion)
          </Check>
          <Check checked={form.onDone} onChange={(v) => set('onDone', v)}>
            … fertig ist
          </Check>
          <Check checked={form.onError} onChange={(v) => set('onError', v)}>
            … mit einem Fehler stoppt (z. B. Rate-Limit)
          </Check>
        </fieldset>

        <Check checked={form.onlyWhenAway} onChange={(v) => set('onlyWhenAway', v)}>
          Nur wenn ich nicht am PC bin (gesperrt oder seit 2 Minuten keine Eingabe)
        </Check>

        {notice && <NoticeBox notice={notice} />}

        <div className="flex flex-wrap gap-2 pt-1">
          <Button primary onClick={save} busy={busy === 'save'} disabled={busy !== null || !dirty}>
            <Save className="size-4" /> Speichern
          </Button>
          <Button onClick={test} busy={busy === 'test'} disabled={busy !== null}>
            <Send className="size-4" /> Testnachricht senden
          </Button>
        </div>

        <p className="flex gap-2 border-t border-border pt-3 text-xs text-muted">
          <Bell className="mt-px size-3.5 shrink-0" />
          <span>
            Die Nachricht enthält nur Projektname und Status, nie den Inhalt deiner Ideen. Sie wird über{' '}
            <Code>{form.server}</Code> zugestellt. Nachrichten kommen nur, solange dieser PC an ist und CC Companion läuft.
          </span>
        </p>
      </div>
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  )
}

function Check({
  checked,
  onChange,
  children
}: {
  checked: boolean
  onChange: (v: boolean) => void
  children: React.ReactNode
}) {
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-accent" />
      <span>{children}</span>
    </label>
  )
}

function IconButton(props: { title: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={props.title}
      aria-label={props.title}
      onClick={props.onClick}
      disabled={props.disabled}
      className="rounded-ui border border-border px-2 text-muted transition-colors duration-150 hover:bg-surface hover:text-text disabled:opacity-40"
    >
      {props.children}
    </button>
  )
}

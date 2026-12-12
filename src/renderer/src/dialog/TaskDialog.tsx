import { useCallback, useEffect, useMemo, useState } from 'react'
import { Lock, Trash2 } from 'lucide-react'
import type { ProjectSummary, Tag } from '@shared/types'
import { DEFAULT_TAG_SUGGESTIONS, PRIORITIES, PRIORITY_LABELS, STATUSES, STATUS_LABELS } from '@shared/labels'
import { SegmentedControl } from '../components/ui'
import { clearDraft, draftsEqual, emptyDraft, loadDraft, saveDraft, type TaskDraft } from './draft'
import { AppearancePicker } from './AppearancePicker'
import { ProjectPicker } from './ProjectPicker'
import { TagInput } from './TagInput'

type Confirm = 'discard' | 'delete' | null

/** Dialog "Neue Aufgabe" / "Aufgabe bearbeiten" (spec 7.3), rendered in its own window. */
export function TaskDialog({ params }: { params: URLSearchParams }) {
  const taskId = params.get('taskId')
  const presetProjectId = params.get('projectId')

  const [baseline, setBaseline] = useState<TaskDraft | null>(null)
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const [restored, setRestored] = useState(false)
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    document.title = taskId ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'
    void (async () => {
      try {
        const [projectList, tagList, task] = await Promise.all([
          window.api.projects.list(),
          window.api.tags.list(),
          taskId ? window.api.tasks.get(taskId) : Promise.resolve(null)
        ])
        if (taskId && !task) throw new Error('Diese Aufgabe gibt es nicht mehr.')
        const base: TaskDraft = task
          ? {
              title: task.title,
              projectId: task.projectId,
              idea: task.idea ?? '',
              priority: task.priority,
              status: task.status,
              color: task.color,
              icon: task.icon,
              tags: task.tags.map((t) => t.name)
            }
          : emptyDraft(projectList.some((p) => p.id === presetProjectId) ? presetProjectId : null)
        const saved = loadDraft(taskId)
        const useSaved = saved !== null && !draftsEqual(saved, base)
        setProjects(projectList)
        setTags(tagList)
        setBaseline(base)
        setDraft(useSaved ? saved : base)
        setRestored(useSaved)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    })()
  }, [taskId, presetProjectId])

  const dirty = draft !== null && baseline !== null && !draftsEqual(draft, baseline)

  // Autosave so an accidentally closed window loses nothing.
  useEffect(() => {
    if (!draft || !baseline) return
    const timer = setTimeout(() => (dirty ? saveDraft(taskId, draft) : clearDraft(taskId)), 250)
    return () => clearTimeout(timer)
  }, [draft, baseline, dirty, taskId])

  const update = (patch: Partial<TaskDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d))

  const closeWindow = useCallback(() => window.close(), [])

  const discard = useCallback(() => {
    clearDraft(taskId)
    closeWindow()
  }, [taskId, closeWindow])

  const save = useCallback(async () => {
    if (!draft || !draft.title.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      const input = { ...draft, idea: draft.idea }
      if (taskId) await window.api.tasks.update(taskId, input)
      else await window.api.tasks.create(input)
      clearDraft(taskId)
      closeWindow()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }, [draft, saving, taskId, closeWindow])

  const remove = async () => {
    if (!taskId) return
    try {
      await window.api.tasks.delete(taskId)
      clearDraft(taskId)
      closeWindow()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        void save()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        if (confirm) setConfirm(null)
        else if (dirty) setConfirm('discard')
        else discard()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [save, discard, dirty, confirm])

  const tagSuggestions = useMemo(() => {
    const names = tags.map((t) => t.name)
    const known = new Set(names.map((n) => n.toLocaleLowerCase('de')))
    return [...names, ...DEFAULT_TAG_SUGGESTIONS.filter((d) => !known.has(d.toLocaleLowerCase('de')))]
  }, [tags])

  const createProject = async (name: string) => {
    const project = await window.api.projects.create({ name })
    setProjects(await window.api.projects.list())
    update({ projectId: project.id })
  }

  if (!draft) {
    return <div className="p-6 text-muted">{error ?? 'Lädt …'}</div>
  }

  return (
    <div className="flex h-full flex-col">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        className="flex-1 space-y-4 overflow-y-auto px-6 pt-5 pb-4"
      >
        <div className="flex items-center gap-1.5 text-xs text-muted">
          <Lock className="size-3" /> Privat – Claude Code sieht diese Aufgabe nicht.
        </div>

        {restored && (
          <div className="flex items-center justify-between rounded-ui border border-status-waiting/40 bg-status-waiting/5 px-3 py-2 text-xs">
            <span>Ungespeicherter Entwurf wiederhergestellt.</span>
            <button
              type="button"
              onClick={() => {
                if (baseline) setDraft(baseline)
                clearDraft(taskId)
                setRestored(false)
              }}
              className="text-muted underline hover:text-text"
            >
              Verwerfen
            </button>
          </div>
        )}

        <Field label="Titel">
          <div className="flex items-center gap-2">
            <AppearancePicker color={draft.color} icon={draft.icon} onChange={update} />
            <input
              autoFocus
              value={draft.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="Was ist die Idee?"
              className="min-w-0 flex-1 rounded-ui border border-border px-3 py-2 text-base outline-none focus:border-accent"
            />
          </div>
        </Field>

        <Field label="Projekt">
          <ProjectPicker
            projects={projects}
            value={draft.projectId}
            onChange={(projectId) => update({ projectId })}
            onCreate={createProject}
          />
        </Field>

        <Field label="Grobe Idee" hint="Markdown erlaubt">
          <textarea
            value={draft.idea}
            onChange={(e) => update({ idea: e.target.value })}
            placeholder="Notizen, Details, Links …"
            className="max-h-72 min-h-24 w-full resize-none rounded-ui border border-border px-3 py-2 outline-none [field-sizing:content] focus:border-accent"
          />
        </Field>

        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <Field label="Priorität">
            <SegmentedControl
              ariaLabel="Priorität"
              value={draft.priority}
              options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))}
              onChange={(priority) => update({ priority })}
            />
          </Field>
          <Field label="Status">
            <SegmentedControl
              ariaLabel="Status"
              value={draft.status}
              options={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
              onChange={(status) => update({ status })}
            />
          </Field>
        </div>

        <Field label="Tags">
          <TagInput value={draft.tags} suggestions={tagSuggestions} onChange={(t) => update({ tags: t })} />
        </Field>
      </form>

      <footer className="flex items-center gap-2 border-t border-border bg-surface px-6 py-3">
        {confirm === 'discard' ? (
          <ConfirmBar
            text="Änderungen verwerfen?"
            confirmLabel="Verwerfen"
            onConfirm={discard}
            onCancel={() => setConfirm(null)}
          />
        ) : confirm === 'delete' ? (
          <ConfirmBar
            text="Aufgabe endgültig löschen?"
            confirmLabel="Löschen"
            onConfirm={() => void remove()}
            onCancel={() => setConfirm(null)}
          />
        ) : (
          <>
            {taskId && (
              <button
                type="button"
                onClick={() => setConfirm('delete')}
                className="flex items-center gap-1.5 rounded-ui px-2 py-1.5 text-muted hover:text-status-error"
              >
                <Trash2 className="size-4" /> Löschen
              </button>
            )}
            <span className="min-w-0 flex-1 truncate text-xs text-status-error">{error}</span>
            <button
              type="button"
              onClick={() => (dirty ? setConfirm('discard') : discard())}
              className="rounded-ui px-3 py-1.5 text-muted hover:text-text"
            >
              Abbrechen
            </button>
            <button
              type="button"
              disabled={!draft.title.trim() || saving}
              onClick={() => void save()}
              title="Strg+Enter"
              className="rounded-ui bg-accent px-4 py-1.5 text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-40"
            >
              Speichern
            </button>
          </>
        )}
      </footer>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2 text-xs font-medium text-muted">
        {label}
        {hint && <span className="font-normal text-muted/70">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

function ConfirmBar(props: { text: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <>
      <span className="flex-1">{props.text}</span>
      <button type="button" autoFocus onClick={props.onCancel} className="rounded-ui px-3 py-1.5 text-muted hover:text-text">
        Zurück
      </button>
      <button
        type="button"
        onClick={props.onConfirm}
        className="rounded-ui bg-status-error px-4 py-1.5 text-white transition-opacity duration-150 hover:opacity-90"
      >
        {props.confirmLabel}
      </button>
    </>
  )
}

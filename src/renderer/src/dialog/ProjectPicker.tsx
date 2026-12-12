import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import type { ProjectSummary } from '@shared/types'

interface Props {
  projects: ProjectSummary[]
  value: string | null
  onChange: (id: string | null) => void
  onCreate: (name: string) => Promise<void>
}

/** Dropdown with search and an inline "+ Neues Projekt" entry (spec 7.3). */
export function ProjectPicker({ projects, value, onChange, onCreate }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const close = () => {
    setOpen(false)
    setQuery('')
    setCreating(false)
    setError(null)
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('de')
    return q ? projects.filter((p) => p.name.toLocaleLowerCase('de').includes(q)) : projects
  }, [projects, query])

  const selected = projects.find((p) => p.id === value)

  const pick = (id: string | null) => {
    onChange(id)
    close()
  }

  const create = async () => {
    try {
      await onCreate(query.trim())
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        className="flex w-full items-center justify-between rounded-ui border border-border bg-bg px-3 py-2 text-left focus:border-accent"
      >
        <span className={selected ? '' : 'text-muted'}>{selected?.name ?? 'Ohne Projekt'}</span>
        <ChevronDown className="size-4 text-muted" />
      </button>

      {open && (
        <div
          className="absolute z-10 mt-1 w-full rounded-card border border-border bg-bg p-1"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              close()
            }
          }}
        >
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setCreating(false)
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              if (creating) void create()
              else if (filtered[0]) pick(filtered[0].id)
            }}
            placeholder={creating ? 'Name des neuen Projekts' : 'Projekt suchen …'}
            className="mb-1 w-full rounded-ui border border-border px-2.5 py-1.5 outline-none focus:border-accent"
          />
          <ul className="max-h-52 overflow-y-auto">
            {!creating && (
              <>
                <Option active={value === null} onClick={() => pick(null)}>
                  <span className="text-muted">Ohne Projekt</span>
                </Option>
                {filtered.map((p) => (
                  <Option key={p.id} active={p.id === value} onClick={() => pick(p.id)}>
                    {p.name}
                  </Option>
                ))}
              </>
            )}
          </ul>
          <div className="mt-1 border-t border-border pt-1">
            {creating ? (
              <div className="flex items-center justify-between gap-2 px-2 py-1">
                <span className="text-xs text-muted">{error ?? 'Enter legt das Projekt an.'}</span>
                <button
                  type="button"
                  disabled={!query.trim()}
                  onClick={() => void create()}
                  className="rounded-ui bg-accent px-2.5 py-1 text-xs text-white disabled:opacity-40"
                >
                  Anlegen
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex w-full items-center gap-2 rounded-ui px-2.5 py-1.5 text-left text-accent hover:bg-surface"
              >
                <Plus className="size-3.5" />
                {query.trim() ? `Neues Projekt „${query.trim()}“` : 'Neues Projekt'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Option(props: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={props.onClick}
        className="flex w-full items-center justify-between rounded-ui px-2.5 py-1.5 text-left hover:bg-surface"
      >
        <span className="truncate">{props.children}</span>
        {props.active && <Check className="size-3.5 text-accent" />}
      </button>
    </li>
  )
}

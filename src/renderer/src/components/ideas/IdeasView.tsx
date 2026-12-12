import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, LayoutList, Rows3, Search, X } from 'lucide-react'
import type { Task, TaskStatus } from '@shared/types'
import { PRIORITIES, PRIORITY_LABELS, STATUSES, STATUS_LABELS } from '@shared/labels'
import { useAppStore } from '../../store/appStore'
import { EmptyState } from '../EmptyState'
import { Chip } from '../ui'
import { computeMove } from '@shared/reorder'
import { TaskRow } from './TaskRow'

const DRAG_TYPE = 'application/x-cc-task'

export function IdeasView() {
  const tasks = useAppStore((s) => s.tasks)
  const view = useAppStore((s) => s.ideasView)
  const filter = useAppStore((s) => s.filter)
  const filterActive =
    filter.search.trim() !== '' || filter.priorities.length > 0 || filter.tagIds.length > 0

  const groups = useMemo(() => {
    if (view === 'list') return [{ status: null, items: tasks }]
    const statuses = STATUSES.filter((s) => filter.showDone || s !== 'done')
    return statuses.map((status) => ({ status, items: tasks.filter((t) => t.status === status) }))
  }, [tasks, view, filter.showDone])

  return (
    <>
      <Toolbar />
      <div className="flex-1 overflow-y-auto px-8 pt-4 pb-8">
        {tasks.length === 0 ? (
          filterActive ? (
            <EmptyState title="Keine Treffer." text="Passe Suche oder Filter an." />
          ) : (
            <EmptyState
              title={filter.showDone ? 'Noch keine Ideen.' : 'Keine offenen Ideen.'}
              text="Nur für dich: Claude Code sieht diese Daten nie. Leg mit „+“ oben rechts los."
            />
          )
        ) : (
          <div className="space-y-6">
            {groups.map((g) => (
              <TaskGroup key={g.status ?? 'all'} status={g.status} items={g.items} />
            ))}
          </div>
        )}
      </div>
    </>
  )
}

function Toolbar() {
  const filter = useAppStore((s) => s.filter)
  const setFilter = useAppStore((s) => s.setFilter)
  const resetFilter = useAppStore((s) => s.resetFilter)
  const tags = useAppStore((s) => s.tags)
  const view = useAppStore((s) => s.ideasView)
  const setView = useAppStore((s) => s.setIdeasView)

  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  const anyFilter = filter.search || filter.priorities.length || filter.tagIds.length

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-8 py-3">
      <label className="flex w-52 items-center gap-2 rounded-ui border border-border px-2.5 py-1.5 focus-within:border-accent">
        <Search className="size-3.5 shrink-0 text-muted" />
        <input
          value={filter.search}
          onChange={(e) => setFilter({ search: e.target.value })}
          onKeyDown={(e) => e.key === 'Escape' && setFilter({ search: '' })}
          placeholder="Suchen …"
          className="min-w-0 flex-1 bg-transparent outline-none"
        />
      </label>

      <div className="flex items-center gap-1.5">
        {[...PRIORITIES].reverse().map((p) => (
          <Chip
            key={p}
            active={filter.priorities.includes(p)}
            onClick={() => setFilter({ priorities: toggle(filter.priorities, p) })}
          >
            {PRIORITY_LABELS[p]}
          </Chip>
        ))}
      </div>

      {tags.length > 0 && (
        <div className="flex max-w-full flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <Chip key={t.id} active={filter.tagIds.includes(t.id)} onClick={() => setFilter({ tagIds: toggle(filter.tagIds, t.id) })}>
              #{t.name}
            </Chip>
          ))}
        </div>
      )}

      {anyFilter ? (
        <button type="button" onClick={resetFilter} className="flex items-center gap-1 text-xs text-muted hover:text-text">
          <X className="size-3" /> Filter zurücksetzen
        </button>
      ) : null}

      <div className="ml-auto flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-muted">
          <input
            type="checkbox"
            checked={filter.showDone}
            onChange={(e) => setFilter({ showDone: e.target.checked })}
            className="accent-accent"
          />
          Erledigte zeigen
        </label>
        <div className="flex rounded-ui border border-border p-0.5">
          <ViewButton active={view === 'grouped'} onClick={() => setView('grouped')} title="Nach Status gruppieren">
            <Rows3 className="size-3.5" />
          </ViewButton>
          <ViewButton active={view === 'list'} onClick={() => setView('list')} title="Einfache Liste">
            <LayoutList className="size-3.5" />
          </ViewButton>
        </div>
      </div>
    </div>
  )
}

function ViewButton(props: { active: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      title={props.title}
      aria-pressed={props.active}
      className={`rounded-[6px] p-1.5 ${props.active ? 'bg-surface text-text' : 'text-muted hover:text-text'}`}
    >
      {props.children}
    </button>
  )
}

/** A status group (or the whole flat list when status is null) with drag & drop reordering. */
function TaskGroup({ status, items }: { status: TaskStatus | null; items: Task[] }) {
  const [collapsed, setCollapsed] = useState(false)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const allTasks = useAppStore((s) => s.tasks)

  const onDragOverRow = (e: React.DragEvent, index: number) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const rect = e.currentTarget.getBoundingClientRect()
    setDropIndex(e.clientY < rect.top + rect.height / 2 ? index : index + 1)
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const id = e.dataTransfer.getData(DRAG_TYPE)
    const index = dropIndex ?? items.length
    setDropIndex(null)
    const dragged = allTasks.find((t) => t.id === id)
    if (!dragged) return
    const move = computeMove(items, id, index, status ?? dragged.status, dragged.status)
    if (move) void window.api.tasks.move(id, move)
  }

  const header = status && (
    <button
      type="button"
      onClick={() => setCollapsed((c) => !c)}
      className="mb-1.5 flex items-center gap-1 text-xs font-semibold tracking-wide text-muted uppercase hover:text-text"
    >
      {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
      {STATUS_LABELS[status]}
      <span className="ml-1 font-normal tabular-nums">{items.length}</span>
    </button>
  )

  return (
    <div>
      {header}
      {!collapsed && (
        <ul
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
            e.preventDefault()
            if (items.length === 0) setDropIndex(0)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropIndex(null)
          }}
          onDrop={onDrop}
          className={`rounded-card border border-border ${items.length === 0 ? 'min-h-11' : ''}`}
        >
          {items.length === 0 && (
            <li className={`px-4 py-3 text-xs text-muted ${dropIndex === 0 ? 'bg-accent/5' : ''}`}>
              Nichts hier. Aufgaben hierher ziehen, um den Status zu ändern.
            </li>
          )}
          {items.map((task, i) => (
            <TaskRow
              key={task.id}
              task={task}
              first={i === 0}
              dropMarker={dropIndex === i ? 'top' : dropIndex === i + 1 && i === items.length - 1 ? 'bottom' : null}
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, task.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => onDragOverRow(e, i)}
              onDragEnd={() => setDropIndex(null)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

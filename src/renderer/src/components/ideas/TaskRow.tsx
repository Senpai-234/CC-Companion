import { Check, GripVertical } from 'lucide-react'
import type { Task } from '@shared/types'
import { PRIORITY_LABELS, STATUS_LABELS } from '@shared/labels'
import { useAppStore } from '../../store/appStore'
import { TagBadge } from '../ui'
import { TaskTile } from '../taskAppearance'

interface Props {
  task: Task
  first: boolean
  dropMarker: 'top' | 'bottom' | null
  onDragStart: (e: React.DragEvent) => void
  onDragOver: (e: React.DragEvent) => void
  onDragEnd: () => void
}

const PRIORITY_STYLES = {
  high: 'text-status-error',
  medium: 'text-muted',
  low: 'text-muted/70'
} as const

export function TaskRow({ task, first, dropMarker, onDragStart, onDragOver, onDragEnd }: Props) {
  const projects = useAppStore((s) => s.projects)
  const showProject = useAppStore((s) => s.selectedProjectId === null)
  const projectName = task.projectId ? projects.find((p) => p.id === task.projectId)?.name : null
  const done = task.status === 'done'
  const ideaPreview = task.idea?.split('\n').find((l) => l.trim())?.replace(/^[#>*\-\s]+/, '')

  const toggleDone = (e: React.MouseEvent) => {
    e.stopPropagation()
    void window.api.tasks.update(task.id, { status: done ? 'open' : 'done' })
  }

  return (
    <li
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onClick={() => void window.api.taskDialog.open({ taskId: task.id })}
      className={`group relative flex cursor-default items-start gap-3 px-3 py-2.5 transition-colors duration-150 hover:bg-surface ${
        first ? 'rounded-t-card' : 'border-t border-border'
      }`}
    >
      {dropMarker && (
        <span
          className={`pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-accent ${
            dropMarker === 'top' ? '-top-px' : '-bottom-px'
          }`}
        />
      )}
      <GripVertical className="mt-0.5 size-4 shrink-0 cursor-grab text-border group-hover:text-muted" />
      <button
        type="button"
        onClick={toggleDone}
        title={done ? 'Wieder öffnen' : 'Als erledigt markieren'}
        className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
          done ? 'border-status-done bg-status-done text-white' : 'border-muted/50 hover:border-status-done'
        }`}
      >
        {done && <Check className="size-3" strokeWidth={3} />}
      </button>

      <TaskTile color={task.color} icon={task.icon} />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={`truncate ${done ? 'text-muted line-through' : ''}`}>{task.title}</span>
          {task.status === 'in_progress' && (
            <span className="shrink-0 text-[11px] text-status-working">{STATUS_LABELS.in_progress}</span>
          )}
        </div>
        {ideaPreview && <p className="truncate text-xs text-muted">{ideaPreview}</p>}
        {(task.tags.length > 0 || (showProject && projectName)) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {showProject && projectName && <span className="mr-1 text-[11px] text-muted">{projectName}</span>}
            {task.tags.map((t) => (
              <TagBadge key={t.id} name={t.name} />
            ))}
          </div>
        )}
      </div>

      <span className={`shrink-0 text-xs ${PRIORITY_STYLES[task.priority]}`}>
        {task.priority !== 'medium' && PRIORITY_LABELS[task.priority]}
      </span>
    </li>
  )
}

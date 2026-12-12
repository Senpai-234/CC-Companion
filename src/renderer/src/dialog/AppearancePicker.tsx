import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import {
  TASK_COLOR_KEYS,
  TASK_COLOR_LABELS,
  TASK_COLORS,
  TASK_ICON_KEYS,
  TASK_ICON_LABELS,
  type TaskColor,
  type TaskIcon
} from '@shared/appearance'
import { TASK_ICONS, TaskTile } from '../components/taskAppearance'

interface Props {
  color: TaskColor | null
  icon: TaskIcon | null
  onChange: (patch: { color?: TaskColor | null; icon?: TaskIcon | null }) => void
}

/** Tile button next to the title; opens a popover to pick colour and icon. */
export function AppearancePicker({ color, icon, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Farbe und Icon wählen"
        className="rounded-card ring-border transition-shadow duration-150 hover:ring-1"
      >
        <TaskTile color={color} icon={icon} size="md" placeholder />
      </button>

      {open && (
        <div
          className="absolute left-0 z-20 mt-1 w-[19.5rem] rounded-card border border-border bg-bg p-3"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              setOpen(false)
            }
          }}
        >
          <div className="mb-1.5 text-xs font-medium text-muted">Farbe</div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Swatch title="Keine Farbe" active={color === null} onClick={() => onChange({ color: null })}>
              <X className="size-3 text-muted" />
            </Swatch>
            {TASK_COLOR_KEYS.map((key) => (
              <Swatch key={key} title={TASK_COLOR_LABELS[key]} active={color === key} hex={TASK_COLORS[key]} onClick={() => onChange({ color: key })} />
            ))}
          </div>

          <div className="mb-1.5 text-xs font-medium text-muted">Icon</div>
          <div className="grid grid-cols-7 gap-1">
            <IconButton title="Kein Icon" active={icon === null} onClick={() => onChange({ icon: null })}>
              <X className="size-4 text-muted" />
            </IconButton>
            {TASK_ICON_KEYS.map((key) => {
              const Icon = TASK_ICONS[key]
              return (
                <IconButton key={key} title={TASK_ICON_LABELS[key]} active={icon === key} onClick={() => onChange({ icon: key })}>
                  <Icon className="size-4" style={color ? { color: TASK_COLORS[color] } : undefined} />
                </IconButton>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function Swatch(props: { title: string; active: boolean; hex?: string; onClick: () => void; children?: React.ReactNode }) {
  return (
    <button
      type="button"
      title={props.title}
      aria-pressed={props.active}
      onClick={props.onClick}
      className={`flex size-6 items-center justify-center rounded-full border ${
        props.active ? 'ring-2 ring-accent ring-offset-1' : ''
      } ${props.hex ? 'border-transparent' : 'border-border'}`}
      style={props.hex ? { backgroundColor: props.hex } : undefined}
    >
      {props.children ?? (props.active && <Check className="size-3.5 text-white" strokeWidth={3} />)}
    </button>
  )
}

function IconButton(props: { title: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={props.title}
      aria-pressed={props.active}
      onClick={props.onClick}
      className={`flex size-9 items-center justify-center rounded-ui transition-colors duration-150 ${
        props.active ? 'bg-surface ring-1 ring-accent' : 'hover:bg-surface'
      }`}
    >
      {props.children}
    </button>
  )
}

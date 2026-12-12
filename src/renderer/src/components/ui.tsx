import type { ReactNode } from 'react'

interface SegmentedProps<T extends string> {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  ariaLabel: string
}

export function SegmentedControl<T extends string>({ value, options, onChange, ariaLabel }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex rounded-ui border border-border bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-[6px] px-3 py-1 transition-colors duration-150 ${
            value === o.value ? 'bg-bg text-text ring-1 ring-border' : 'text-muted hover:text-text'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Chip({
  active,
  onClick,
  children,
  title
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors duration-150 ${
        active ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:text-text'
      }`}
    >
      {children}
    </button>
  )
}

export function TagBadge({ name }: { name: string }) {
  return <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted ring-1 ring-border">{name}</span>
}

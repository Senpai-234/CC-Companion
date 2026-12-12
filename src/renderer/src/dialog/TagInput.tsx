import { useMemo, useState } from 'react'
import { X } from 'lucide-react'

interface Props {
  value: string[]
  suggestions: string[]
  onChange: (tags: string[]) => void
}

const lower = (s: string) => s.toLocaleLowerCase('de')

/** Free-text tags with autocomplete; Enter or comma adds, Backspace removes the last one. */
export function TagInput({ value, suggestions, onChange }: Props) {
  const [text, setText] = useState('')

  const available = useMemo(() => {
    const chosen = new Set(value.map(lower))
    const q = lower(text.trim())
    return suggestions.filter((s) => !chosen.has(lower(s)) && (!q || lower(s).includes(q))).slice(0, 8)
  }, [suggestions, value, text])

  const add = (raw: string) => {
    const name = raw.trim().replace(/^#/, '')
    if (!name) return
    // Reuse the spelling of an existing tag.
    const canonical = suggestions.find((s) => lower(s) === lower(name)) ?? name
    if (!value.some((v) => lower(v) === lower(canonical))) onChange([...value, canonical])
    setText('')
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-ui border border-border px-2 py-1.5 focus-within:border-accent">
        {value.map((tag) => (
          <span key={tag} className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-xs ring-1 ring-border">
            {tag}
            <button
              type="button"
              onClick={() => onChange(value.filter((v) => v !== tag))}
              title={`${tag} entfernen`}
              className="text-muted hover:text-text"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          value={text}
          onChange={(e) => {
            const v = e.target.value
            if (v.endsWith(',')) add(v.slice(0, -1))
            else setText(v)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.ctrlKey && text.trim()) {
              e.preventDefault()
              add(text)
            } else if (e.key === 'Backspace' && !text && value.length) {
              onChange(value.slice(0, -1))
            }
          }}
          onBlur={() => add(text)}
          placeholder={value.length ? '' : 'Tag eingeben …'}
          className="min-w-24 flex-1 bg-transparent py-0.5 outline-none"
        />
      </div>
      {available.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {available.map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(s)}
              className="rounded-full border border-dashed border-border px-2 py-0.5 text-xs text-muted hover:border-accent hover:text-accent"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

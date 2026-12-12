import type { ReactNode } from 'react'

export function EmptyState({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-card border border-dashed border-border p-8 text-center">
      <p className="font-medium">{title}</p>
      {text && <p className="mt-1.5 text-muted">{text}</p>}
      {children}
    </div>
  )
}

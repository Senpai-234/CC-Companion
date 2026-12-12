import type { TaskMove, TaskStatus } from './types'

interface Orderable {
  id: string
  status: TaskStatus
}

/**
 * Translates a drop into a TaskMove.
 * `items` is the target group as shown (may contain the dragged task),
 * `dropIndex` the gap the task was dropped into (0 = above the first item).
 * Returns null when nothing would change.
 */
export function computeMove(
  items: Orderable[],
  draggedId: string,
  dropIndex: number,
  targetStatus: TaskStatus,
  currentStatus: TaskStatus
): TaskMove | null {
  const from = items.findIndex((t) => t.id === draggedId)
  let index = dropIndex
  if (from !== -1 && from < dropIndex) index -= 1
  const rest = items.filter((t) => t.id !== draggedId)
  index = Math.max(0, Math.min(index, rest.length))

  const statusChanged = targetStatus !== currentStatus
  if (!statusChanged && from === index) return null

  const move: TaskMove = {
    beforeId: rest[index - 1]?.id ?? null,
    afterId: rest[index]?.id ?? null
  }
  if (statusChanged) move.status = targetStatus
  return move
}

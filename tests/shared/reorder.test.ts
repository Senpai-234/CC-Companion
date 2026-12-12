import { describe, expect, it } from 'vitest'
import { computeMove } from '../../src/shared/reorder'

const items = ['a', 'b', 'c', 'd'].map((id) => ({ id, status: 'open' as const }))

describe('computeMove', () => {
  it('moves down between neighbours', () => {
    // drag a into the gap between c and d
    expect(computeMove(items, 'a', 3, 'open', 'open')).toEqual({ beforeId: 'c', afterId: 'd' })
  })

  it('moves up to the top', () => {
    expect(computeMove(items, 'c', 0, 'open', 'open')).toEqual({ beforeId: null, afterId: 'a' })
  })

  it('moves to the end', () => {
    expect(computeMove(items, 'a', 4, 'open', 'open')).toEqual({ beforeId: 'd', afterId: null })
  })

  it('returns null when dropped where it already is', () => {
    expect(computeMove(items, 'b', 1, 'open', 'open')).toBeNull()
    expect(computeMove(items, 'b', 2, 'open', 'open')).toBeNull()
  })

  it('changes the status when dropped into another group', () => {
    expect(computeMove(items, 'x', 2, 'open', 'done')).toEqual({ beforeId: 'b', afterId: 'c', status: 'open' })
    expect(computeMove([], 'x', 0, 'done', 'open')).toEqual({ beforeId: null, afterId: null, status: 'done' })
  })
})

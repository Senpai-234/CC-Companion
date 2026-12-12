import { describe, expect, it } from 'vitest'
import { projectStatus, relativeTime } from '../../src/shared/projectStatus'
import type { CcSession } from '../../src/shared/types'

const now = Date.parse('2026-12-12T12:00:00Z')
const s = (projectId: string, status: CcSession['status'], minutesAgo = 1): CcSession => ({
  sessionId: `${projectId}-${status}-${minutesAgo}`,
  projectId,
  status,
  statusDetail: null,
  title: null,
  model: null,
  projectDir: null,
  lastCwd: null,
  lastEventAt: new Date(now - minutesAgo * 60_000).toISOString(),
  lastTool: null,
  lastAction: null,
  lastPrompt: null,
  openToolName: null,
  openToolSince: null,
  startedAt: null,
  endedAt: null,
  todos: []
})

describe('projectStatus', () => {
  it('picks the loudest active session of the project', () => {
    const sessions = [s('a', 'done'), s('a', 'working'), s('a', 'waiting'), s('b', 'error')]
    expect(projectStatus(sessions, 'a', now)).toBe('waiting')
    expect(projectStatus(sessions, null, now)).toBe('waiting')
    expect(projectStatus([s('a', 'done'), s('a', 'working')], 'a', now)).toBe('working')
  })
  it('ignores ended sessions and applies the stale rule', () => {
    expect(projectStatus([s('a', 'ended')], 'a', now)).toBeNull()
    expect(projectStatus([s('a', 'working', 15), s('a', 'done')], 'a', now)).toBe('stale')
  })
})

describe('relativeTime', () => {
  it('formats in German', () => {
    expect(relativeTime(new Date(now - 10_000).toISOString(), now)).toBe('gerade eben')
    expect(relativeTime(new Date(now - 5 * 60_000).toISOString(), now)).toBe('vor 5 min')
    expect(relativeTime(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe('vor 3 h')
    expect(relativeTime(new Date(now - 2 * 86_400_000).toISOString(), now)).toBe('vor 2 Tagen')
  })
})

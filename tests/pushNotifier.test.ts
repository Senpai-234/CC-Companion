import { describe, expect, it, vi } from 'vitest'
import { createPushNotifier, WAITING_DELAY_MS, type StatusChange } from '../src/main/notifications/pushNotifier'
import { sendNtfy } from '../src/main/notifications/ntfy'
import { defaultPushSettings, pushSettingsSchema, type PushSettings } from '../src/shared/pushSettings'
import type { CcSession, SessionStatus } from '../src/shared/types'

function session(status: SessionStatus, extra: Partial<CcSession> = {}): CcSession {
  return {
    sessionId: 's1', projectId: 'p1', status, statusDetail: null, title: null, model: null, projectDir: null,
    lastCwd: null, lastEventAt: null, lastTool: null, lastAction: null, lastPrompt: null, openToolName: null,
    openToolSince: null, startedAt: null, endedAt: null, todos: [], ...extra
  }
}

function setup(overrides: Partial<PushSettings> = {}) {
  const settings: PushSettings = { ...defaultPushSettings('topic123'), enabled: true, ...overrides }
  let current = session('working')
  let away = true
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = []
  const sent: { title: string; message: string }[] = []
  const notifier = createPushNotifier({
    getSettings: () => settings,
    getSession: () => current,
    projectName: () => 'shop-app',
    isAway: () => away,
    send: async (m) => {
      sent.push(m)
    },
    setTimer: (fn, ms) => {
      const t = { fn, ms, cleared: false }
      timers.push(t)
      return t
    },
    clearTimer: (t) => {
      ;(t as { cleared: boolean }).cleared = true
    }
  })
  const change = (from: SessionStatus | null, to: SessionStatus, extra: Partial<CcSession> = {}) => {
    current = session(to, extra)
    notifier.onStatusChange({ sessionId: 's1', from, to } satisfies StatusChange)
  }
  return {
    notifier, sent, timers, change,
    setAway: (v: boolean) => (away = v),
    setCurrent: (s: CcSession) => (current = s)
  }
}

describe('push notifier', () => {
  it('notifies when work is done, with project name and last action', () => {
    const { sent, change } = setup()
    change('working', 'done', { lastAction: 'Bearbeitet App.tsx' })
    expect(sent).toEqual([expect.objectContaining({ title: 'shop-app: Claude ist fertig', message: 'Zuletzt: Bearbeitet App.tsx' })])
  })

  it('does not notify "done" after a session start or when disabled', () => {
    const a = setup()
    a.change('idle', 'done')
    expect(a.sent).toHaveLength(0)
    const b = setup({ onDone: false })
    b.change('working', 'done')
    expect(b.sent).toHaveLength(0)
    const c = setup({ enabled: false })
    c.change('working', 'error')
    expect(c.sent).toHaveLength(0)
  })

  it('waits 20 s before reporting "waiting" and skips it if resolved meanwhile', () => {
    const { sent, timers, change, setCurrent } = setup()
    change('working', 'waiting', { statusDetail: 'Bash' })
    expect(sent).toHaveLength(0)
    expect(timers[0]?.ms).toBe(WAITING_DELAY_MS)
    timers[0]!.fn()
    expect(sent[0]?.title).toBe('shop-app: Claude wartet auf dich')
    expect(sent[0]?.message).toContain('Bash')

    change('waiting', 'working')
    change('working', 'waiting')
    // Status moved on before the timer fired.
    setCurrent(session('working'))
    timers[1]!.fn()
    expect(sent).toHaveLength(1)
  })

  it('cancels a pending waiting timer when the status changes', () => {
    const { timers, change } = setup()
    change('working', 'waiting')
    change('waiting', 'working')
    expect(timers[0]?.cleared).toBe(true)
  })

  it('stays quiet while the user is at the PC unless configured otherwise', () => {
    const a = setup()
    a.setAway(false)
    a.change('working', 'error', { statusDetail: 'rate_limit' })
    expect(a.sent).toHaveLength(0)
    const b = setup({ onlyWhenAway: false })
    b.setAway(false)
    b.change('working', 'error', { statusDetail: 'rate_limit' })
    expect(b.sent[0]?.message).toBe('Fehler: rate_limit')
  })

  it('does not repeat the same state, but re-arms after leaving it', () => {
    const { sent, change } = setup()
    change('working', 'done')
    change('done', 'done')
    expect(sent).toHaveLength(1)
    change('done', 'working')
    change('working', 'done')
    expect(sent).toHaveLength(2)
  })
})

describe('sendNtfy', () => {
  it('posts JSON to the server root with optional token', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    await sendNtfy(
      { server: 'https://ntfy.example.com/', topic: 'abc', token: 'tk' },
      { title: 'Ü', message: 'm', priority: 3, tags: [] },
      fetchMock as unknown as typeof fetch
    )
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://ntfy.example.com')
    expect(JSON.parse(init.body as string)).toEqual({ topic: 'abc', title: 'Ü', message: 'm', priority: 3, tags: [] })
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer tk')
  })

  it('reports server errors', async () => {
    const fetchMock = vi.fn(async () => new Response('forbidden', { status: 403 }))
    await expect(
      sendNtfy({ server: 'https://ntfy.sh', topic: 'a', token: '' }, { title: 't', message: 'm', priority: 3, tags: [] }, fetchMock as unknown as typeof fetch)
    ).rejects.toThrow(/403: forbidden/)
  })
})

describe('push settings schema', () => {
  it('validates server and topic', () => {
    const ok = defaultPushSettings('Abc_123-x')
    expect(pushSettingsSchema.parse(ok)).toEqual(ok)
    expect(() => pushSettingsSchema.parse({ ...ok, topic: 'mit leerzeichen' })).toThrow()
    expect(() => pushSettingsSchema.parse({ ...ok, server: 'ftp://x' })).toThrow()
  })
})

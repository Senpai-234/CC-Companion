import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { drainQueue, parseQueue } from '../src/main/events/eventQueue'
import { startEventServer, type RunningEventServer } from '../src/main/events/eventServer'
import { loadOrCreateToken, readHookConfig, writeHookConfig } from '../src/main/events/hookConfig'
import type { HookEnvelope } from '../src/shared/ccEvents'

const running: RunningEventServer[] = []
afterEach(async () => {
  for (const s of running.splice(0)) await s.close()
})

const envelope = (id: string, at: string): HookEnvelope => ({
  event_id: id,
  received_at: at,
  payload: { session_id: 's', hook_event_name: 'Stop' }
})

async function post(port: number, body: string, token = 'tok'): Promise<number> {
  const res = await fetch(`http://127.0.0.1:${port}/event`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CC-Token': token },
    body
  })
  return res.status
}

describe('event server', () => {
  it('accepts valid events with the right token', async () => {
    const got: HookEnvelope[] = []
    const server = await startEventServer({ token: 'tok', port: 0, onEvent: (e) => got.push(e) })
    running.push(server)
    const body = JSON.stringify({ ...envelope('e1', '2026-12-12T10:00:00Z'), payload: { session_id: 's', hook_event_name: 'Stop', extra: 1 } })
    expect(await post(server.port, body)).toBe(204)
    expect(got[0]?.payload).toMatchObject({ session_id: 's', extra: 1 })
  })

  it('rejects wrong tokens, bad payloads, other routes and oversized bodies', async () => {
    const got: HookEnvelope[] = []
    const server = await startEventServer({ token: 'tok', port: 0, onEvent: (e) => got.push(e) })
    running.push(server)
    const ok = JSON.stringify(envelope('e1', 'x'))
    expect(await post(server.port, ok, 'nope')).toBe(401)
    expect(await post(server.port, '{"payload":{}}')).toBe(400)
    expect(await post(server.port, 'not json')).toBe(400)
    expect((await fetch(`http://127.0.0.1:${server.port}/other`)).status).toBe(404)
    expect(await post(server.port, JSON.stringify({ ...envelope('e2', 'x'), pad: 'x'.repeat(1_100_000) }))).toBe(413)
    expect(got).toHaveLength(0)
  })

  it('moves to the next port when the default is taken', async () => {
    const blocker = createServer()
    const taken = await new Promise<number>((r) => blocker.listen(0, '127.0.0.1', () => r((blocker.address() as { port: number }).port)))
    try {
      const server = await startEventServer({ token: 't', port: taken, onEvent: () => {} })
      running.push(server)
      expect(server.port).toBeGreaterThan(taken)
    } finally {
      blocker.close()
    }
  })
})

describe('event queue', () => {
  it('sorts by time, drops duplicates and broken lines', () => {
    const text = [
      JSON.stringify(envelope('b', '2026-12-12T10:00:02Z')),
      '{"broken":',
      JSON.stringify(envelope('a', '2026-12-12T10:00:01Z')),
      JSON.stringify(envelope('b', '2026-12-12T10:00:02Z')),
      ''
    ].join('\n')
    expect(parseQueue(text).map((e) => e.event_id)).toEqual(['a', 'b'])
  })

  it('drains and removes the queue file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-queue-'))
    writeFileSync(join(dir, 'queue.jsonl'), JSON.stringify(envelope('a', 'x')) + '\r\n')
    expect(drainQueue(dir)).toHaveLength(1)
    expect(existsSync(join(dir, 'queue.jsonl'))).toBe(false)
    expect(drainQueue(dir)).toEqual([])
  })
})

describe('hook config', () => {
  it('keeps the token across restarts and writes port changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-cfg-'))
    const token = loadOrCreateToken(dir)
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    writeHookConfig(dir, { port: 47821, token })
    expect(loadOrCreateToken(dir)).toBe(token)
    writeHookConfig(dir, { port: 47822, token })
    expect(readHookConfig(dir)).toEqual({ port: 47822, token })
    expect(JSON.parse(readFileSync(join(dir, 'hook-config.json'), 'utf8')).port).toBe(47822)
  })
})

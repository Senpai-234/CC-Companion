import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const HOOK = resolve(__dirname, '../src/main/hooks/hook.cjs')

interface RunResult {
  code: number | null
  stdout: string
  stderr: string
  ms: number
}

function runHook(dir: string, input: string, env: Record<string, string> = {}): Promise<RunResult> {
  return new Promise((done) => {
    const started = Date.now()
    const child = spawn(process.execPath, [HOOK], {
      env: { ...process.env, CC_COMPANION_DIR: dir, ...env, ELECTRON_RUN_AS_NODE: '1' }
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('close', (code) => done({ code, stdout, stderr, ms: Date.now() - started }))
    child.stdin.end(input)
  })
}

const servers: Server[] = []
afterEach(() => {
  for (const s of servers.splice(0)) s.close()
})

function startServer(handler: (body: string, token: string | undefined) => number): Promise<number> {
  return new Promise((ready) => {
    const server = createServer((req, res) => {
      let body = ''
      req.on('data', (c) => (body += c))
      req.on('end', () => {
        res.statusCode = handler(body, req.headers['x-cc-token'] as string | undefined)
        res.end()
      })
    })
    servers.push(server)
    server.listen(0, '127.0.0.1', () => ready((server.address() as AddressInfo).port))
  })
}

const event = JSON.stringify({
  session_id: 's1',
  hook_event_name: 'PostToolUse',
  cwd: 'C:/dev/app',
  tool_name: 'Read',
  tool_input: { file_path: 'C:/dev/app/src/x.ts' },
  tool_response: { content: 'x'.repeat(10_000) }
})

describe('hook.cjs', () => {
  it('posts the event with token and project_dir, silently', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-hook-'))
    const received: { body: string; token?: string }[] = []
    const port = await startServer((body, token) => {
      received.push({ body, token })
      return 204
    })
    writeFileSync(join(dir, 'hook-config.json'), JSON.stringify({ port, token: 'secret' }))

    const r = await runHook(dir, event, { CLAUDE_PROJECT_DIR: 'C:\\dev\\app' })
    expect(r).toMatchObject({ code: 0, stdout: '', stderr: '' })
    expect(received).toHaveLength(1)
    expect(received[0]!.token).toBe('secret')
    const envelope = JSON.parse(received[0]!.body)
    expect(envelope.event_id).toMatch(/^[0-9a-f-]{36}$/)
    expect(envelope.payload.project_dir).toBe('C:\\dev\\app')
    expect(envelope.payload.tool_response).toBeUndefined()
    expect(existsSync(join(dir, 'queue.jsonl'))).toBe(false)
  })

  it('keeps tool_response for task tools and truncates long strings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-hook-'))
    let body = ''
    const port = await startServer((b) => {
      body = b
      return 204
    })
    writeFileSync(join(dir, 'hook-config.json'), JSON.stringify({ port, token: 't' }))
    await runHook(
      dir,
      JSON.stringify({
        session_id: 's',
        hook_event_name: 'PostToolUse',
        tool_name: 'TaskCreate',
        tool_input: { subject: 'y'.repeat(5000) },
        tool_response: { task: { id: '1' } }
      })
    )
    const payload = JSON.parse(body).payload
    expect(payload.tool_response).toEqual({ task: { id: '1' } })
    expect(payload.tool_input.subject.length).toBeLessThan(2100)
  })

  it('queues the event when the app is not running', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-hook-'))
    // Port with nothing listening.
    const port = await startServer(() => 204)
    servers.pop()!.close()
    writeFileSync(join(dir, 'hook-config.json'), JSON.stringify({ port, token: 't' }))

    const r = await runHook(dir, event)
    expect(r).toMatchObject({ code: 0, stdout: '', stderr: '' })
    expect(r.ms).toBeLessThan(1500)
    const lines = readFileSync(join(dir, 'queue.jsonl'), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0]!).payload.session_id).toBe('s1')
  })

  it('queues when no config exists and when the server rejects the token', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-hook-'))
    await runHook(dir, event)
    const port = await startServer(() => 401)
    writeFileSync(join(dir, 'hook-config.json'), JSON.stringify({ port, token: 'wrong' }))
    await runHook(dir, event)
    expect(readFileSync(join(dir, 'queue.jsonl'), 'utf8').trim().split('\n')).toHaveLength(2)
  })

  it('exits 0 silently on invalid input', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-hook-'))
    const r = await runHook(dir, 'not json{')
    expect(r).toMatchObject({ code: 0, stdout: '', stderr: '' })
    expect(existsSync(join(dir, 'queue.jsonl'))).toBe(false)
  })

  it('gives up within the time budget when the server hangs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-hook-'))
    const server = createServer(() => {
      /* never answers */
    })
    servers.push(server)
    const port = await new Promise<number>((r) => server.listen(0, '127.0.0.1', () => r((server.address() as AddressInfo).port)))
    writeFileSync(join(dir, 'hook-config.json'), JSON.stringify({ port, token: 't' }))
    const r = await runHook(dir, event)
    expect(r).toMatchObject({ code: 0, stdout: '', stderr: '' })
    expect(r.ms).toBeLessThan(1500)
    expect(existsSync(join(dir, 'queue.jsonl'))).toBe(true)
  })
})

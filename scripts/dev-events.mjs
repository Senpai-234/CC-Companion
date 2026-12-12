#!/usr/bin/env node
/**
 * Fake event generator (spec 11): plays realistic Claude Code hook payloads
 * through the real hook script into the DEV app (%APPDATA%\CCCompanion-dev).
 *
 *   npm run dev:events            ~70 s, realistic pacing
 *   npm run dev:events -- --fast  same story in ~7 s
 *
 * If the app is not running, the hook queues the events and the app picks
 * them up on its next start.
 */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const HOOK = join(here, '..', 'src', 'main', 'hooks', 'hook.cjs')
const speed = process.argv.includes('--fast') ? 10 : 1

function devDataDir() {
  const appData =
    process.env.APPDATA ??
    (process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Application Support')
      : (process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config')))
  return join(appData, 'CCCompanion-dev')
}

const DATA_DIR = devDataDir()
const BASE = process.platform === 'win32' ? 'C:\\Users\\demo\\Projekte' : '/home/demo/projekte'
const SHOP = join(BASE, 'shop-app')
const BLOG = join(BASE, 'blog')

function session(id, projectDir, model) {
  let n = 0
  const common = (extra) => ({
    session_id: id,
    transcript_path: join(homedir(), '.claude', 'projects', 'demo', `${id}.jsonl`),
    cwd: projectDir,
    permission_mode: 'default',
    ...extra
  })
  const tool = (name, input, agent) => {
    const tool_use_id = `toolu_${id}_${++n}`
    const a = agent ? { agent_id: `agent_${agent}`, agent_type: agent } : {}
    return {
      pre: common({ hook_event_name: 'PreToolUse', tool_name: name, tool_input: input, tool_use_id, ...a }),
      post: common({ hook_event_name: 'PostToolUse', tool_name: name, tool_input: input, tool_use_id, tool_response: { ok: true }, ...a })
    }
  }
  return { id, projectDir, model, ev: (hook_event_name, extra = {}) => common({ hook_event_name, ...extra }), tool }
}

const a = session('demo-shop-1', SHOP, 'claude-opus-5-5')
const b = session('demo-blog-1', BLOG, 'claude-sonnet-5-5')
const c = session('demo-shop-2', SHOP, 'claude-haiku-5-5')
const a2 = session('demo-shop-3', SHOP, 'claude-opus-5-5')

const readCart = a.tool('Read', { file_path: join(SHOP, 'src', 'cart', 'Cart.tsx') })
const editCart = a.tool('Edit', { file_path: join(SHOP, 'src', 'cart', 'Cart.tsx'), old_string: 'a', new_string: 'b' })
const tests = a.tool('Bash', { command: 'npm test', description: 'Tests ausführen' })
const push = a.tool('Bash', { command: 'git push origin feature/cart', description: 'Branch pushen' })
const grep = b.tool('Grep', { pattern: 'publishedAt' }, 'Explore')
const readPost = b.tool('Read', { file_path: join(BLOG, 'content', 'post.md') }, 'Explore')
const createTask = b.tool('TaskCreate', { subject: 'RSS-Feed erzeugen' })
const writeFeed = b.tool('Write', { file_path: join(BLOG, 'src', 'feed.ts'), content: 'export {}' })
const build = b.tool('Bash', { command: 'npm run build', description: 'Blog bauen', run_in_background: true })
const c1 = c.tool('Read', { file_path: join(SHOP, 'README.md') })

/** [second, session, payload] */
const steps = [
  [0, a, a.ev('SessionStart', { source: 'startup', model: a.model })],
  [1, a, a.ev('UserPromptSubmit', { prompt: 'Der Warenkorb rechnet den Rabatt doppelt. Bitte finden und mit Test fixen.' })],
  [2, a, readCart.pre],
  [3, a, readCart.post],
  [4, b, b.ev('SessionStart', { source: 'startup', model: b.model })],
  [5, a, editCart.pre],
  [6, a, editCart.post],
  [6, b, b.ev('UserPromptSubmit', { prompt: 'Füge einen RSS-Feed hinzu und plane die Schritte als Aufgaben.' })],
  [7, b, b.ev('TaskCreated', { task_id: '1', task_subject: 'Bestehende Posts analysieren' })],
  [7, b, b.ev('TaskCreated', { task_id: '2', task_subject: 'Feed-Generator schreiben' })],
  [7, b, b.ev('TaskCreated', { task_id: '3', task_subject: 'Build prüfen' })],
  [8, a, tests.pre],
  [9, b, b.ev('SubagentStart', { agent_id: 'agent_Explore', agent_type: 'Explore' })],
  [10, b, grep.pre],
  [11, b, grep.post],
  [12, b, readPost.pre],
  [13, b, readPost.post],
  [14, b, b.ev('SubagentStop', { agent_id: 'agent_Explore', agent_type: 'Explore', last_assistant_message: 'Posts haben publishedAt.' })],
  [15, b, b.ev('TaskCompleted', { task_id: '1', task_subject: 'Bestehende Posts analysieren' })],
  [16, b, createTask.pre],
  [17, b, { ...createTask.post, tool_response: { task: { id: '4', subject: 'RSS-Feed erzeugen' } } }],
  [18, c, c.ev('SessionStart', { source: 'startup', model: c.model })],
  [19, c, c.ev('UserPromptSubmit', { prompt: 'Fasse die README zusammen.' })],
  [20, c, c1.pre],
  [21, c, c1.post],
  [22, c, c.ev('StopFailure', { error: 'rate_limit', error_details: 'Rate limit reached, retry in 60 s' })],
  [24, b, writeFeed.pre],
  [25, b, writeFeed.post],
  [26, b, b.ev('TaskCompleted', { task_id: '2', task_subject: 'Feed-Generator schreiben' })],
  [27, a, tests.post],
  [28, a, push.pre],
  [28, a, a.ev('PermissionRequest', { tool_name: 'Bash', tool_input: push.pre.tool_input })],
  [34, a, a.ev('Notification', { notification_type: 'permission_prompt', title: 'Erlaubnis nötig', message: 'Claude möchte Bash ausführen: git push' })],
  [36, b, build.pre],
  [37, b, build.post],
  [38, b, b.ev('Stop', { last_assistant_message: 'Build läuft im Hintergrund.', background_tasks: [{ id: 'bash_1', description: 'npm run build' }] })],
  [45, a, push.post],
  [47, a, a.ev('Stop', { last_assistant_message: 'Rabatt-Bug behoben, Tests grün, Branch gepusht.', background_tasks: [] })],
  [52, b, b.ev('TaskCompleted', { task_id: '3', task_subject: 'Build prüfen' })],
  [53, b, b.ev('Stop', { last_assistant_message: 'Fertig.', background_tasks: [] })],
  [56, c, c.ev('SessionEnd', { reason: 'prompt_input_exit' })],
  [60, a, a.ev('SessionEnd', { reason: 'clear' })],
  [60, a2, a2.ev('SessionStart', { source: 'clear', model: a2.model })],
  [62, a2, a2.ev('UserPromptSubmit', { prompt: 'Jetzt die Versandkosten im Checkout anzeigen.' })],
  [63, a2, a2.ev('PreToolUse', { tool_name: 'Glob', tool_input: { pattern: 'src/checkout/**' }, tool_use_id: 'toolu_x' })],
  [66, a2, a2.ev('Interrupt', { source: 'user', reason: 'stop' })]
]

function fire(projectDir, payload) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [HOOK], {
      env: { ...process.env, CC_COMPANION_DIR: DATA_DIR, CLAUDE_PROJECT_DIR: projectDir },
      stdio: ['pipe', 'ignore', 'ignore']
    })
    child.on('close', resolve)
    child.stdin.end(JSON.stringify(payload))
  })
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

console.log(`Spiele ${steps.length} Events nach ${DATA_DIR} (${speed === 1 ? 'Echtzeit' : 'schnell'}) …`)
const started = Date.now()
const pending = []
for (const [sec, s, payload] of steps) {
  const wait = (sec * 1000) / speed - (Date.now() - started)
  if (wait > 0) await sleep(wait)
  console.log(`${String(sec).padStart(3)} s  ${s.id.padEnd(12)} ${payload.hook_event_name}${payload.tool_name ? ` (${payload.tool_name})` : ''}`)
  pending.push(fire(s.projectDir, { ...payload, prompt_id: randomUUID() }))
}
await Promise.all(pending)
console.log('Fertig.')

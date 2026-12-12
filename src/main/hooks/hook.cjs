'use strict'
/**
 * CC Companion hook for Claude Code (spec section 5.1).
 *
 * Claude Code runs this script for every subscribed hook event and pipes the
 * event JSON to stdin. The script forwards it to the app's local event server
 * and falls back to a queue file when the app is not running.
 *
 * Hard rules: never write to stdout/stderr, always exit 0, finish in < 1 s.
 * Plain Node.js, no dependencies, so it runs with any `node.exe`.
 */
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const crypto = require('node:crypto')

const HARD_LIMIT_MS = 950
const POST_TIMEOUT_MS = 800
const MAX_INPUT_BYTES = 1024 * 1024
const MAX_TEXT = 2000
/** Tools whose tool_response the app needs (Claude Code task list). */
const KEEP_RESPONSE_TOOLS = new Set(['TaskCreate', 'TaskUpdate', 'TodoWrite'])

// Config and queue live next to this script (installed into the app data folder).
// CC_COMPANION_DIR overrides that for development and tests.
const DIR = process.env.CC_COMPANION_DIR || __dirname
const CONFIG_FILE = path.join(DIR, 'hook-config.json')
const QUEUE_FILE = path.join(DIR, 'queue.jsonl')

let finished = false
function finish() {
  if (finished) return
  finished = true
  process.exit(0)
}

// Never let anything reach the terminal or Claude Code.
process.on('uncaughtException', finish)
process.on('unhandledRejection', finish)
setTimeout(finish, HARD_LIMIT_MS).unref()

function truncate(value) {
  if (typeof value === 'string') return value.length > MAX_TEXT ? value.slice(0, MAX_TEXT) + '…' : value
  if (Array.isArray(value)) return value.slice(0, 200).map(truncate)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = truncate(v)
    return out
  }
  return value
}

/** Keeps events small: drops bulky tool output and shortens long strings. */
function slim(payload) {
  const out = Object.assign({}, payload)
  if ('tool_response' in out && !KEEP_RESPONSE_TOOLS.has(out.tool_name)) delete out.tool_response
  return truncate(out)
}

function appendToQueue(envelope) {
  try {
    fs.mkdirSync(DIR, { recursive: true })
    fs.appendFileSync(QUEUE_FILE, JSON.stringify(envelope) + '\n', 'utf8')
  } catch (_) {
    // Losing one event is better than disturbing Claude Code.
  }
}

function readConfig() {
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))
    if (typeof cfg.port === 'number' && typeof cfg.token === 'string') return cfg
  } catch (_) {}
  return null
}

function send(envelope) {
  const cfg = readConfig()
  if (!cfg) {
    appendToQueue(envelope)
    return finish()
  }
  const body = Buffer.from(JSON.stringify(envelope), 'utf8')
  let settled = false
  const fail = () => {
    if (settled) return
    settled = true
    appendToQueue(envelope)
    finish()
  }
  const req = http.request(
    {
      host: '127.0.0.1',
      port: cfg.port,
      path: '/event',
      method: 'POST',
      timeout: POST_TIMEOUT_MS,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': body.length,
        'X-CC-Token': cfg.token
      }
    },
    (res) => {
      res.resume()
      if (res.statusCode === 204 || res.statusCode === 200) {
        settled = true
        finish()
      } else {
        fail()
      }
    }
  )
  req.on('timeout', () => {
    req.destroy()
    fail()
  })
  req.on('error', fail)
  req.end(body)
}

function main() {
  const chunks = []
  let size = 0
  process.stdin.on('data', (chunk) => {
    size += chunk.length
    if (size > MAX_INPUT_BYTES) return finish()
    chunks.push(chunk)
  })
  process.stdin.on('error', finish)
  process.stdin.on('end', () => {
    let payload
    try {
      payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch (_) {
      return finish()
    }
    if (!payload || typeof payload !== 'object') return finish()
    payload = slim(payload)
    if (process.env.CLAUDE_PROJECT_DIR) payload.project_dir = process.env.CLAUDE_PROJECT_DIR
    send({
      event_id: crypto.randomUUID(),
      received_at: new Date().toISOString(),
      payload
    })
  })
}

try {
  main()
} catch (_) {
  finish()
}

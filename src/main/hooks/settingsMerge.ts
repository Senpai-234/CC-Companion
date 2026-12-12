/**
 * Pure helpers that add or remove CC Companion's entries in Claude Code's
 * settings.json (spec 5.4). Foreign entries are never touched.
 */

export const HOOK_EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'Notification',
  'Stop',
  'StopFailure',
  'Interrupt',
  'SubagentStart',
  'SubagentStop',
  'TaskCreated',
  'TaskCompleted',
  'SessionEnd'
] as const

/** Our entries are recognised by this marker inside an `args` value. */
export const MARKER = 'CCCompanion'

export type Settings = Record<string, unknown>

interface HookHandler {
  type?: unknown
  command?: unknown
  args?: unknown
  [key: string]: unknown
}

interface MatcherGroup {
  matcher?: unknown
  hooks?: unknown
  [key: string]: unknown
}

export interface HookTarget {
  nodePath: string
  hookPath: string
  denyRule: string | null
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function isOurHandler(h: unknown): boolean {
  if (!isObject(h)) return false
  const args = (h as HookHandler).args
  return Array.isArray(args) && args.some((a) => typeof a === 'string' && a.includes(MARKER))
}

/** Forward slashes, as Claude Code's exec form expects on Windows too. */
export function toForwardSlashes(p: string): string {
  return p.replace(/\\/g, '/')
}

export function ourHandler(target: HookTarget): HookHandler {
  return {
    type: 'command',
    command: toForwardSlashes(target.nodePath),
    args: [toForwardSlashes(target.hookPath)],
    async: true,
    timeout: 5
  }
}

/** Removes our handlers everywhere; drops groups/events that become empty. */
export function removeOurHooks(settings: Settings, denyRules: string[] = []): Settings {
  const next: Settings = { ...settings }
  if (isObject(next['hooks'])) {
    const hooks: Record<string, unknown> = { ...next['hooks'] }
    for (const [event, groups] of Object.entries(hooks)) {
      if (!Array.isArray(groups)) continue
      const kept = groups.flatMap((g: unknown) => {
        if (!isObject(g) || !Array.isArray((g as MatcherGroup).hooks)) return [g]
        const handlers = (g as MatcherGroup).hooks as unknown[]
        const remaining = handlers.filter((h) => !isOurHandler(h))
        if (remaining.length === handlers.length) return [g]
        return remaining.length ? [{ ...g, hooks: remaining }] : []
      })
      if (kept.length) hooks[event] = kept
      else delete hooks[event]
    }
    if (Object.keys(hooks).length) next['hooks'] = hooks
    else delete next['hooks']
  }
  if (denyRules.length && isObject(next['permissions'])) {
    const permissions: Record<string, unknown> = { ...next['permissions'] }
    if (Array.isArray(permissions['deny'])) {
      const deny = (permissions['deny'] as unknown[]).filter((r) => !(typeof r === 'string' && denyRules.includes(r)))
      if (deny.length) permissions['deny'] = deny
      else delete permissions['deny']
    }
    if (Object.keys(permissions).length) next['permissions'] = permissions
    else delete next['permissions']
  }
  return next
}

/**
 * Adds our handler to every subscribed event. Idempotent: existing entries of
 * ours are replaced (e.g. a new node path), foreign entries stay as they are.
 */
export function addOurHooks(settings: Settings, target: HookTarget, previousDenyRules: string[] = []): Settings {
  const next = removeOurHooks(settings, previousDenyRules)
  const hooks: Record<string, unknown> = isObject(next['hooks']) ? { ...next['hooks'] } : {}
  for (const event of HOOK_EVENTS) {
    const groups = Array.isArray(hooks[event]) ? [...(hooks[event] as unknown[])] : []
    groups.push({ hooks: [ourHandler(target)] })
    hooks[event] = groups
  }
  next['hooks'] = hooks

  if (target.denyRule) {
    const permissions: Record<string, unknown> = isObject(next['permissions']) ? { ...next['permissions'] } : {}
    const deny = Array.isArray(permissions['deny']) ? [...(permissions['deny'] as unknown[])] : []
    if (!deny.includes(target.denyRule)) deny.push(target.denyRule)
    permissions['deny'] = deny
    next['permissions'] = permissions
  }
  return next
}

export interface HookState {
  /** Events that carry our handler. */
  events: string[]
  nodePath: string | null
  hookPath: string | null
}

export function readOurHooks(settings: Settings): HookState {
  const state: HookState = { events: [], nodePath: null, hookPath: null }
  if (!isObject(settings['hooks'])) return state
  for (const [event, groups] of Object.entries(settings['hooks'])) {
    if (!Array.isArray(groups)) continue
    for (const g of groups) {
      const handlers = isObject(g) && Array.isArray(g['hooks']) ? (g['hooks'] as unknown[]) : []
      const ours = handlers.find(isOurHandler) as HookHandler | undefined
      if (!ours) continue
      if (!state.events.includes(event)) state.events.push(event)
      if (typeof ours.command === 'string') state.nodePath = ours.command
      const arg = (ours.args as unknown[]).find((a) => typeof a === 'string' && a.includes(MARKER))
      if (typeof arg === 'string') state.hookPath = arg
    }
  }
  return state
}

/**
 * Parses settings.json, tolerating comments and trailing commas (JSONC).
 * Returns whether comments were present: they cannot be preserved on write.
 */
export function parseSettings(text: string): { settings: Settings; hadComments: boolean } {
  if (!text.trim()) return { settings: {}, hadComments: false }
  let out = ''
  let hadComments = false
  let i = 0
  let inString = false
  while (i < text.length) {
    const ch = text[i]!
    const next = text[i + 1]
    if (inString) {
      out += ch
      if (ch === '\\') {
        out += next ?? ''
        i += 2
        continue
      }
      if (ch === '"') inString = false
      i++
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      i++
    } else if (ch === '/' && next === '/') {
      hadComments = true
      while (i < text.length && text[i] !== '\n') i++
    } else if (ch === '/' && next === '*') {
      hadComments = true
      const end = text.indexOf('*/', i + 2)
      i = end === -1 ? text.length : end + 2
    } else {
      out += ch
      i++
    }
  }
  // Trailing commas before } or ]
  out = out.replace(/,(\s*[}\]])/g, '$1')
  const parsed: unknown = JSON.parse(out.replace(/^\uFEFF/, ''))
  if (!isObject(parsed)) throw new Error('settings.json enthält kein JSON-Objekt.')
  return { settings: parsed, hadComments }
}

import { describe, expect, it } from 'vitest'
import {
  addOurHooks,
  HOOK_EVENTS,
  parseSettings,
  readOurHooks,
  removeOurHooks
} from '../src/main/hooks/settingsMerge'

const target = {
  nodePath: 'C:\\Program Files\\nodejs\\node.exe',
  hookPath: 'C:\\Users\\Jürgen Ö\\AppData\\Roaming\\CCCompanion\\hook.js',
  denyRule: 'Read(~/AppData/Roaming/CCCompanion/**)'
}

const foreign = {
  model: 'opus',
  env: { FOO: '1' },
  permissions: { allow: ['Bash(npm test)'], deny: ['Read(./.env)'] },
  hooks: {
    PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo hi' }] }],
    Stop: [{ hooks: [{ type: 'command', command: 'notify.sh' }] }]
  }
}

describe('settings merge', () => {
  it('adds exec-form async hooks for every event with forward slashes', () => {
    const s = addOurHooks({}, target)
    const hooks = s['hooks'] as Record<string, { hooks: Record<string, unknown>[] }[]>
    expect(Object.keys(hooks).sort()).toEqual([...HOOK_EVENTS].sort())
    expect(hooks['Stop']![0]!.hooks[0]).toEqual({
      type: 'command',
      command: 'C:/Program Files/nodejs/node.exe',
      args: ['C:/Users/Jürgen Ö/AppData/Roaming/CCCompanion/hook.js'],
      async: true,
      timeout: 5
    })
    expect((s['permissions'] as { deny: string[] }).deny).toEqual([target.denyRule])
  })

  it('never touches foreign settings and hooks', () => {
    const s = addOurHooks(structuredClone(foreign), target)
    expect(s['model']).toBe('opus')
    expect(s['env']).toEqual({ FOO: '1' })
    const hooks = s['hooks'] as Record<string, unknown[]>
    expect(hooks['PreToolUse']![0]).toEqual(foreign.hooks.PreToolUse[0])
    expect(hooks['PreToolUse']).toHaveLength(2)
    expect((s['permissions'] as { deny: string[]; allow: string[] })).toEqual({
      allow: ['Bash(npm test)'],
      deny: ['Read(./.env)', target.denyRule]
    })
  })

  it('is idempotent and updates our entry instead of duplicating it', () => {
    const once = addOurHooks(structuredClone(foreign), target)
    const twice = addOurHooks(once, { ...target, nodePath: 'D:/node/node.exe' }, [target.denyRule])
    expect((twice['hooks'] as Record<string, unknown[]>)['Stop']).toHaveLength(2)
    expect(readOurHooks(twice).nodePath).toBe('D:/node/node.exe')
    expect((twice['permissions'] as { deny: string[] }).deny.filter((r) => r === target.denyRule)).toHaveLength(1)
  })

  it('install then uninstall restores the original settings exactly', () => {
    const installed = addOurHooks(structuredClone(foreign), target)
    expect(removeOurHooks(installed, [target.denyRule])).toEqual(foreign)
    expect(removeOurHooks(addOurHooks({}, target), [target.denyRule])).toEqual({})
  })

  it('keeps foreign handlers that share a group with ours', () => {
    const mixed = {
      hooks: {
        Stop: [{ hooks: [{ type: 'command', command: 'x' }, { type: 'command', command: 'node', args: ['C:/CCCompanion/hook.js'] }] }]
      }
    }
    expect(removeOurHooks(mixed)).toEqual({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'x' }] }] } })
  })

  it('reports what is installed', () => {
    expect(readOurHooks({}).events).toEqual([])
    const state = readOurHooks(addOurHooks({}, target))
    expect(state.events).toHaveLength(HOOK_EVENTS.length)
    expect(state.hookPath).toContain('CCCompanion/hook.js')
  })
})

describe('parseSettings', () => {
  it('reads plain JSON, BOM and empty files', () => {
    expect(parseSettings('{"a":1}').settings).toEqual({ a: 1 })
    expect(parseSettings('\uFEFF{"a":1}').settings).toEqual({ a: 1 })
    expect(parseSettings('  ')).toEqual({ settings: {}, hadComments: false })
  })

  it('tolerates comments and trailing commas but reports comments', () => {
    const r = parseSettings('{\n // note\n "url": "https://x//y", /* block */ "list": [1,2,],\n}')
    expect(r.settings).toEqual({ url: 'https://x//y', list: [1, 2] })
    expect(r.hadComments).toBe(true)
  })

  it('rejects invalid JSON and non-objects', () => {
    expect(() => parseSettings('{"a":')).toThrow()
    expect(() => parseSettings('[1]')).toThrow()
  })
})

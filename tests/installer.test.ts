import { mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createHookInstaller, denyRuleFor } from '../src/main/hooks/installer'
import { HOOK_EVENTS } from '../src/main/hooks/settingsMerge'

function setup(settings?: string) {
  const home = mkdtempSync(join(tmpdir(), 'cc-home-'))
  const dataDir = join(home, 'AppData', 'Roaming', 'CCCompanion')
  const settingsPath = join(home, '.claude', 'settings.json')
  if (settings !== undefined) {
    mkdirSync(join(home, '.claude'), { recursive: true })
    writeFileSync(settingsPath, settings)
  }
  const installer = createHookInstaller({
    home,
    dataDir,
    settingsPath,
    hookSource: '// hook',
    findNode: async () => 'C:\\Program Files\\nodejs\\node.exe',
    now: () => new Date(2026, 11, 12, 14, 30, 0)
  })
  const read = () => JSON.parse(readFileSync(settingsPath, 'utf8'))
  const backups = () => readdirSync(join(home, '.claude')).filter((f) => f.includes('.bak-'))
  return { home, dataDir, settingsPath, installer, read, backups }
}

describe('hook installer', () => {
  it('builds the deny rule relative to the home folder', () => {
    expect(denyRuleFor('/h/AppData/Roaming/CCCompanion', '/h')).toBe('Read(~/AppData/Roaming/CCCompanion/**)')
    expect(denyRuleFor('/data/CCCompanion', '/h')).toBe('Read(//data/CCCompanion/**)')
  })

  it('installs into a missing settings.json without a backup', async () => {
    const { installer, read, dataDir } = setup()
    const r = await installer.install({ addDenyRule: true })
    expect(r.backupPath).toBeNull()
    expect(Object.keys(read().hooks)).toHaveLength(HOOK_EVENTS.length)
    expect(read().permissions.deny).toEqual(['Read(~/AppData/Roaming/CCCompanion/**)'])
    expect(readFileSync(join(dataDir, 'hook.js'), 'utf8')).toBe('// hook')
    expect(installer.status()).toMatchObject({ connected: true, partial: false, denyRuleActive: true })
  })

  it('backs up first, keeps foreign content and is idempotent', async () => {
    const original = { model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } }
    const { installer, read, backups, settingsPath } = setup(JSON.stringify(original))
    const r = await installer.install({ addDenyRule: false })
    expect(r.backupPath).toBe(`${settingsPath}.bak-20261212-143000`)
    expect(JSON.parse(readFileSync(r.backupPath!, 'utf8'))).toEqual(original)
    await installer.install({ addDenyRule: false })
    expect(read().model).toBe('opus')
    expect(read().hooks.Stop).toHaveLength(2)
    expect(read().permissions).toBeUndefined()
    expect(backups()).toHaveLength(2)
  })

  it('disconnect removes only our entries', async () => {
    const original = { model: 'opus', permissions: { deny: ['Read(./.env)'] } }
    const { installer, read } = setup(JSON.stringify(original))
    await installer.install({ addDenyRule: true })
    const r = installer.uninstall()
    expect(r.backupPath).not.toBeNull()
    expect(read()).toEqual(original)
    expect(installer.status()).toMatchObject({ connected: false, partial: false })
    // Nothing of ours left: no write, no extra backup.
    expect(installer.uninstall().backupPath).toBeNull()
  })

  it('aborts on invalid JSON and writes nothing', async () => {
    const { installer, settingsPath, backups, dataDir } = setup('{"model": "opus",')
    await expect(installer.install({ addDenyRule: true })).rejects.toThrow(/kein gültiges JSON/)
    expect(readFileSync(settingsPath, 'utf8')).toBe('{"model": "opus",')
    expect(backups()).toHaveLength(0)
    expect(existsSync(join(dataDir, 'hook.js'))).toBe(false)
    expect(installer.status().error).toMatch(/kein gültiges JSON/)
  })

  it('aborts with a clear message when node is missing', async () => {
    const { home, dataDir, settingsPath } = setup('{}')
    const installer = createHookInstaller({ home, dataDir, settingsPath, hookSource: '', findNode: async () => null })
    await expect(installer.install({ addDenyRule: true })).rejects.toThrow(/Node\.js wurde nicht gefunden/)
    expect(readFileSync(settingsPath, 'utf8')).toBe('{}')
  })

  it('reports comments that could not be kept', async () => {
    const { installer } = setup('{\n  // mein Kommentar\n  "model": "opus"\n}')
    expect((await installer.install({ addDenyRule: false })).hadComments).toBe(true)
  })

  it('reports a partial installation', async () => {
    const { installer, settingsPath, read } = setup()
    await installer.install({ addDenyRule: false })
    const s = read()
    delete s.hooks.Stop
    writeFileSync(settingsPath, JSON.stringify(s))
    expect(installer.status()).toMatchObject({ connected: false, partial: true })
  })
})

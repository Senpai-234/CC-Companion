import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../src/main/db/database'
import { getSchemaVersion, LATEST_SCHEMA_VERSION, migrate, migrations, type Migration } from '../../src/main/db/migrations'

function tableNames(db: Database.Database): string[] {
  return db
    .prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name)
}

describe('migrations', () => {
  it('creates the full schema on a fresh database', () => {
    const db = openDatabase(':memory:')
    expect(getSchemaVersion(db)).toBe(LATEST_SCHEMA_VERSION)
    expect(tableNames(db)).toEqual([
      'app_settings',
      'attachments',
      'cc_events',
      'cc_sessions',
      'cc_todos',
      'projects',
      'reminders',
      'tags',
      'task_tags',
      'tasks'
    ])
  })

  it('is idempotent', () => {
    const db = openDatabase(':memory:')
    expect(migrate(db)).toBe(LATEST_SCHEMA_VERSION)
    expect(migrate(db)).toBe(LATEST_SCHEMA_VERSION)
  })

  it('applies only pending migrations, in order', () => {
    const db = new Database(':memory:')
    const applied: number[] = []
    const list: Migration[] = [2, 1, 3].map((version) => ({
      version,
      description: `m${version}`,
      up: () => applied.push(version)
    }))
    migrate(db, list.slice(0, 2))
    expect(applied).toEqual([1, 2])
    migrate(db, list)
    expect(applied).toEqual([1, 2, 3])
    expect(getSchemaVersion(db)).toBe(3)
  })

  it('rolls back a failing migration and keeps the old version', () => {
    const db = new Database(':memory:')
    const list: Migration[] = [
      { version: 1, description: 'ok', up: (d) => d.exec('CREATE TABLE a (x)') },
      {
        version: 2,
        description: 'fails',
        up: (d) => {
          d.exec('CREATE TABLE b (x)')
          throw new Error('boom')
        }
      }
    ]
    expect(() => migrate(db, list)).toThrow('boom')
    expect(getSchemaVersion(db)).toBe(1)
    expect(tableNames(db)).toEqual(['a'])
  })

  it('refuses a database from a newer app version', () => {
    const db = new Database(':memory:')
    db.pragma('user_version = 999')
    expect(() => migrate(db)).toThrow(/neuer als diese App-Version/)
  })

  it('upgrades a v1 database to the latest version without losing tasks', () => {
    const db = new Database(':memory:')
    migrate(db, migrations.filter((m) => m.version === 1))
    db.prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('t1', 'Alt', 'x', 'x')").run()
    migrate(db)
    expect(getSchemaVersion(db)).toBe(LATEST_SCHEMA_VERSION)
    expect(db.prepare("SELECT title, color, icon FROM tasks WHERE id = 't1'").get()).toEqual({
      title: 'Alt',
      color: null,
      icon: null
    })
  })

  it('enables foreign keys', () => {
    const db = openDatabase(':memory:')
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
  })
})

describe('settings repository', () => {
  it('stores JSON values', async () => {
    const { createSettingsRepository } = await import('../../src/main/db/repositories/settingsRepository')
    const repo = createSettingsRepository(openDatabase(':memory:'))
    expect(repo.get('x')).toBeNull()
    repo.set('x', { a: 1 })
    repo.set('x', { a: 2 })
    expect(repo.get('x')).toEqual({ a: 2 })
  })
})

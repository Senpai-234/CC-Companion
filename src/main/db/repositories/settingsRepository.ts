import type { Db } from '../database'

/** Small typed key/value store for app settings (JSON values). */
export function createSettingsRepository(db: Db, now: () => Date = () => new Date()) {
  const getStmt = db.prepare<[string], { value_json: string }>('SELECT value_json FROM app_settings WHERE key = ?')
  const setStmt = db.prepare(`
    INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
  `)
  return {
    get<T>(key: string): T | null {
      const row = getStmt.get(key)
      if (!row) return null
      try {
        return JSON.parse(row.value_json) as T
      } catch {
        return null
      }
    },
    set<T>(key: string, value: T): void {
      setStmt.run(key, JSON.stringify(value), now().toISOString())
    }
  }
}

export type SettingsRepository = ReturnType<typeof createSettingsRepository>

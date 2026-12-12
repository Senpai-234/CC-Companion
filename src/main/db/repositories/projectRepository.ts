import { randomUUID } from 'node:crypto'
import type { Db } from '../database'
import type { Project, ProjectSource, ProjectSummary } from '@shared/types'
import { createProjectInputSchema, type CreateProjectInput } from '@shared/schemas'
import { normalizeProjectPath } from '@shared/paths'

interface ProjectRow {
  id: string
  name: string
  path: string | null
  source: ProjectSource
  color: string | null
  archived: number
  created_at: string
  updated_at: string
}

interface ProjectSummaryRow extends ProjectRow {
  open_task_count: number
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    source: row.source,
    color: row.color,
    archived: row.archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function createProjectRepository(db: Db, now: () => Date = () => new Date()) {
  const listStmt = db.prepare<[], ProjectSummaryRow>(`
    SELECT p.*,
           (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status != 'done') AS open_task_count
      FROM projects p
     WHERE p.archived = 0
     ORDER BY p.name COLLATE NOCASE
  `)
  const getStmt = db.prepare<[string], ProjectRow>('SELECT * FROM projects WHERE id = ?')
  const insertStmt = db.prepare(`
    INSERT INTO projects (id, name, path, source, color, archived, created_at, updated_at)
    VALUES (@id, @name, @path, @source, @color, 0, @created_at, @updated_at)
  `)

  return {
    list(): ProjectSummary[] {
      return listStmt.all().map((row) => ({
        ...toProject(row),
        openTaskCount: row.open_task_count
      }))
    },

    get(id: string): Project | null {
      const row = getStmt.get(id)
      return row ? toProject(row) : null
    },

    /**
     * Finds the project for a normalized folder: exact match or the closest
     * parent folder that is a known project (spec 6).
     */
    findByFolder(normalizedPath: string): Project | null {
      const rows = db
        .prepare<[string, string], ProjectRow>(
          `SELECT * FROM projects
            WHERE path IS NOT NULL AND (path = ? OR substr(?, 1, length(path) + 1) = path || '/')
            ORDER BY length(path) DESC LIMIT 1`
        )
        .all(normalizedPath, normalizedPath)
      return rows[0] ? toProject(rows[0]) : null
    },

    create(input: CreateProjectInput, source: ProjectSource = 'manual'): Project {
      const parsed = createProjectInputSchema.parse(input)
      const timestamp = now().toISOString()
      const id = randomUUID()
      const path = parsed.path ? normalizeProjectPath(parsed.path) : null
      if (path && db.prepare('SELECT 1 FROM projects WHERE path = ?').get(path)) {
        throw new Error('Für diesen Ordner gibt es schon ein Projekt.')
      }
      insertStmt.run({
        id,
        name: parsed.name,
        path,
        source,
        color: parsed.color ?? null,
        created_at: timestamp,
        updated_at: timestamp
      })
      return toProject(getStmt.get(id)!)
    }
  }
}

export type ProjectRepository = ReturnType<typeof createProjectRepository>

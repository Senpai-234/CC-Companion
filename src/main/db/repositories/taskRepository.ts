import { randomUUID } from 'node:crypto'
import type { Db } from '../database'
import type { Tag, Task, TaskFilter, TaskMove, TaskPriority, TaskStatus } from '@shared/types'
import type { TaskColor, TaskIcon } from '@shared/appearance'
import { taskInputSchema, taskPatchSchema, type TaskInput, type TaskPatch } from '@shared/schemas'

interface TaskRow {
  id: string
  project_id: string | null
  title: string
  idea: string | null
  priority: TaskPriority
  status: TaskStatus
  sort_order: number | null
  color: TaskColor | null
  icon: TaskIcon | null
  created_at: string
  updated_at: string
  done_at: string | null
}

interface TagRow {
  id: string
  name: string
  color: string | null
}

const SORT_STEP = 1024

/** Case- and umlaut-aware "contains", registered as SQL function (SQLite's LIKE only folds ASCII). */
function registerSearchFunction(db: Db): void {
  db.function('ci_contains', { deterministic: true }, (haystack: unknown, needle: unknown) => {
    if (typeof haystack !== 'string' || typeof needle !== 'string') return 0
    return haystack.toLocaleLowerCase('de').includes(needle.toLocaleLowerCase('de')) ? 1 : 0
  })
}

export function createTagRepository(db: Db) {
  const listStmt = db.prepare<[], TagRow>('SELECT * FROM tags ORDER BY name COLLATE NOCASE')
  const findStmt = db.prepare<[string], TagRow>('SELECT * FROM tags WHERE name = ? COLLATE NOCASE')
  const insertStmt = db.prepare('INSERT INTO tags (id, name, color) VALUES (?, ?, NULL)')

  return {
    list(): Tag[] {
      return listStmt.all()
    },
    /** Returns the tag with this name (case-insensitive), creating it if needed. */
    ensure(name: string): Tag {
      const existing = findStmt.get(name)
      if (existing) return existing
      const id = randomUUID()
      insertStmt.run(id, name)
      return { id, name, color: null }
    },
    /** Removes tags no task uses any more. */
    pruneUnused(): void {
      db.prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM task_tags)').run()
    }
  }
}

export type TagRepository = ReturnType<typeof createTagRepository>

export function createTaskRepository(db: Db, now: () => Date = () => new Date()) {
  registerSearchFunction(db)
  const tags = createTagRepository(db)

  const getStmt = db.prepare<[string], TaskRow>('SELECT * FROM tasks WHERE id = ?')
  const tagsForTaskStmt = db.prepare<[string], TagRow>(`
    SELECT t.* FROM tags t JOIN task_tags tt ON tt.tag_id = t.id
     WHERE tt.task_id = ? ORDER BY t.name COLLATE NOCASE
  `)
  const minSortStmt = db.prepare<[], { v: number | null }>('SELECT MIN(sort_order) AS v FROM tasks')
  const insertStmt = db.prepare(`
    INSERT INTO tasks (id, project_id, title, idea, priority, status, sort_order, color, icon, created_at, updated_at, done_at)
    VALUES (@id, @project_id, @title, @idea, @priority, @status, @sort_order, @color, @icon, @created_at, @updated_at, @done_at)
  `)
  const updateStmt = db.prepare(`
    UPDATE tasks SET project_id = @project_id, title = @title, idea = @idea, priority = @priority,
           status = @status, sort_order = @sort_order, color = @color, icon = @icon, updated_at = @updated_at, done_at = @done_at
     WHERE id = @id
  `)
  const clearTagsStmt = db.prepare('DELETE FROM task_tags WHERE task_id = ?')
  const addTagStmt = db.prepare('INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)')

  function toTask(row: TaskRow): Task {
    return {
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      idea: row.idea,
      priority: row.priority,
      status: row.status,
      sortOrder: row.sort_order ?? 0,
      color: row.color,
      icon: row.icon,
      tags: tagsForTaskStmt.all(row.id),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      doneAt: row.done_at
    }
  }

  function setTags(taskId: string, names: string[]): void {
    clearTagsStmt.run(taskId)
    for (const name of names) addTagStmt.run(taskId, tags.ensure(name).id)
  }

  function nextDoneAt(prev: TaskRow | null, status: TaskStatus, timestamp: string): string | null {
    if (status !== 'done') return null
    return prev?.status === 'done' ? prev.done_at : timestamp
  }

  function require(id: string): TaskRow {
    const row = getStmt.get(id)
    if (!row) throw new Error('Aufgabe nicht gefunden.')
    return row
  }

  return {
    list(filter: TaskFilter = {}): Task[] {
      const where: string[] = []
      const params: unknown[] = []
      if (filter.projectId !== undefined) {
        where.push('project_id = ?')
        params.push(filter.projectId)
      }
      if (filter.statuses?.length) {
        where.push(`status IN (${filter.statuses.map(() => '?').join(',')})`)
        params.push(...filter.statuses)
      }
      if (filter.priorities?.length) {
        where.push(`priority IN (${filter.priorities.map(() => '?').join(',')})`)
        params.push(...filter.priorities)
      }
      for (const tagId of filter.tagIds ?? []) {
        where.push('EXISTS (SELECT 1 FROM task_tags tt WHERE tt.task_id = tasks.id AND tt.tag_id = ?)')
        params.push(tagId)
      }
      const search = filter.search?.trim()
      if (search) {
        where.push(`(ci_contains(title, ?) OR ci_contains(idea, ?) OR EXISTS (
          SELECT 1 FROM task_tags tt JOIN tags g ON g.id = tt.tag_id
           WHERE tt.task_id = tasks.id AND ci_contains(g.name, ?)))`)
        params.push(search, search, search)
      }
      const sql = `SELECT * FROM tasks ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
                   ORDER BY sort_order, created_at DESC`
      return db.prepare<unknown[], TaskRow>(sql).all(...params).map(toTask)
    },

    get(id: string): Task | null {
      const row = getStmt.get(id)
      return row ? toTask(row) : null
    },

    /** New tasks go to the top of the list. */
    create(input: TaskInput): Task {
      const data = taskInputSchema.parse(input)
      const timestamp = now().toISOString()
      const id = randomUUID()
      db.transaction(() => {
        const min = minSortStmt.get()?.v
        insertStmt.run({
          id,
          project_id: data.projectId,
          title: data.title,
          idea: data.idea,
          priority: data.priority,
          status: data.status,
          sort_order: min == null ? 0 : min - SORT_STEP,
          color: data.color ?? null,
          icon: data.icon ?? null,
          created_at: timestamp,
          updated_at: timestamp,
          done_at: nextDoneAt(null, data.status, timestamp)
        })
        setTags(id, data.tags)
      })()
      return this.get(id)!
    },

    update(id: string, patch: TaskPatch): Task {
      const data = taskPatchSchema.parse(patch)
      const timestamp = now().toISOString()
      db.transaction(() => {
        const prev = require(id)
        const status = data.status ?? prev.status
        updateStmt.run({
          id,
          project_id: data.projectId !== undefined ? data.projectId : prev.project_id,
          title: data.title ?? prev.title,
          idea: data.idea !== undefined ? data.idea : prev.idea,
          priority: data.priority ?? prev.priority,
          status,
          sort_order: prev.sort_order,
          color: data.color !== undefined ? data.color : prev.color,
          icon: data.icon !== undefined ? data.icon : prev.icon,
          updated_at: timestamp,
          done_at: nextDoneAt(prev, status, timestamp)
        })
        if (data.tags) {
          setTags(id, data.tags)
          tags.pruneUnused()
        }
      })()
      return this.get(id)!
    },

    /**
     * Places a task between two neighbours (fractional sort order) and optionally
     * moves it into another status group.
     */
    move(id: string, move: TaskMove): Task {
      const timestamp = now().toISOString()
      db.transaction(() => {
        const prev = require(id)
        const before = move.beforeId ? require(move.beforeId).sort_order ?? 0 : null
        const after = move.afterId ? require(move.afterId).sort_order ?? 0 : null
        let sortOrder: number
        if (before !== null && after !== null) sortOrder = (before + after) / 2
        else if (before !== null) sortOrder = before + SORT_STEP
        else if (after !== null) sortOrder = after - SORT_STEP
        else sortOrder = prev.sort_order ?? 0
        const status = move.status ?? prev.status
        updateStmt.run({
          id,
          project_id: prev.project_id,
          title: prev.title,
          idea: prev.idea,
          priority: prev.priority,
          status,
          sort_order: sortOrder,
          color: prev.color,
          icon: prev.icon,
          updated_at: timestamp,
          done_at: nextDoneAt(prev, status, timestamp)
        })
      })()
      return this.get(id)!
    },

    delete(id: string): void {
      db.transaction(() => {
        db.prepare('DELETE FROM tasks WHERE id = ?').run(id)
        tags.pruneUnused()
      })()
    }
  }
}

export type TaskRepository = ReturnType<typeof createTaskRepository>

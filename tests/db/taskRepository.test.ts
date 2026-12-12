import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../src/main/db/database'
import { createProjectRepository } from '../../src/main/db/repositories/projectRepository'
import { createTagRepository, createTaskRepository } from '../../src/main/db/repositories/taskRepository'
import type { TaskInput } from '../../src/shared/schemas'

function setup() {
  const db = openDatabase(':memory:')
  let clock = Date.parse('2026-12-12T10:00:00.000Z')
  const now = () => new Date((clock += 1000))
  const projects = createProjectRepository(db, now)
  const tasks = createTaskRepository(db, now)
  const tags = createTagRepository(db)
  const project = projects.create({ name: 'App' })
  const base: TaskInput = { title: 'T', projectId: project.id, idea: null, priority: 'medium', status: 'open', tags: [] }
  return { db, projects, tasks, tags, project, base }
}

describe('taskRepository', () => {
  it('creates a task with tags, trimming and deduplicating', () => {
    const { tasks, base } = setup()
    const t = tasks.create({ ...base, title: '  Dark Mode  ', idea: '  ', tags: ['UI', 'ui', 'Feature'] })
    expect(t.title).toBe('Dark Mode')
    expect(t.idea).toBeNull()
    expect(t.tags.map((g) => g.name)).toEqual(['Feature', 'UI'])
    expect(t.doneAt).toBeNull()
  })

  it('reuses existing tags case-insensitively', () => {
    const { tasks, tags, base } = setup()
    tasks.create({ ...base, tags: ['Bug'] })
    tasks.create({ ...base, tags: ['bug'] })
    expect(tags.list().map((g) => g.name)).toEqual(['Bug'])
  })

  it('rejects an empty title', () => {
    const { tasks, base } = setup()
    expect(() => tasks.create({ ...base, title: ' ' })).toThrow()
  })

  it('puts new tasks on top', () => {
    const { tasks, base } = setup()
    tasks.create({ ...base, title: 'first' })
    tasks.create({ ...base, title: 'second' })
    expect(tasks.list().map((t) => t.title)).toEqual(['second', 'first'])
  })

  it('sets and clears done_at with the status', () => {
    const { tasks, base } = setup()
    const t = tasks.create(base)
    const done = tasks.update(t.id, { status: 'done' })
    expect(done.doneAt).not.toBeNull()
    // Staying done keeps the original timestamp.
    expect(tasks.update(t.id, { title: 'x' }).doneAt).toBe(done.doneAt)
    expect(tasks.update(t.id, { status: 'open' }).doneAt).toBeNull()
  })

  it('updates only the given fields and replaces tags, pruning unused ones', () => {
    const { tasks, tags, base } = setup()
    const t = tasks.create({ ...base, idea: 'Idee', tags: ['Bug'] })
    const u = tasks.update(t.id, { priority: 'high', tags: ['UI'] })
    expect(u).toMatchObject({ title: 'T', idea: 'Idee', priority: 'high' })
    expect(u.tags.map((g) => g.name)).toEqual(['UI'])
    expect(tags.list().map((g) => g.name)).toEqual(['UI'])
  })

  it('filters by project, status, priority and tags', () => {
    const { tasks, projects, base, tags } = setup()
    const other = projects.create({ name: 'Other' })
    tasks.create({ ...base, title: 'a', priority: 'high', tags: ['Bug'] })
    tasks.create({ ...base, title: 'b', status: 'done', tags: ['Bug', 'UI'] })
    tasks.create({ ...base, title: 'c', projectId: other.id })
    const bug = tags.list().find((g) => g.name === 'Bug')!
    const ui = tags.list().find((g) => g.name === 'UI')!
    const titles = (f: Parameters<typeof tasks.list>[0]) => tasks.list(f).map((t) => t.title).sort()

    expect(titles({ projectId: base.projectId! })).toEqual(['a', 'b'])
    expect(titles({ statuses: ['open'] })).toEqual(['a', 'c'])
    expect(titles({ priorities: ['high'] })).toEqual(['a'])
    expect(titles({ tagIds: [bug.id] })).toEqual(['a', 'b'])
    expect(titles({ tagIds: [bug.id, ui.id] })).toEqual(['b'])
  })

  it('searches title, idea and tags case-insensitively, including umlauts', () => {
    const { tasks, base } = setup()
    tasks.create({ ...base, title: 'Über-Ansicht bauen' })
    tasks.create({ ...base, title: 'x', idea: 'Die GRÖSSE anpassen' })
    tasks.create({ ...base, title: 'y', tags: ['Refactor'] })
    tasks.create({ ...base, title: 'z' })
    expect(tasks.list({ search: 'über' }).map((t) => t.title)).toEqual(['Über-Ansicht bauen'])
    expect(tasks.list({ search: 'grösse' }).map((t) => t.title)).toEqual(['x'])
    expect(tasks.list({ search: 'refac' }).map((t) => t.title)).toEqual(['y'])
  })

  it('moves a task between neighbours and across status groups', () => {
    const { tasks, base } = setup()
    const c = tasks.create({ ...base, title: 'c' })
    const b = tasks.create({ ...base, title: 'b' })
    const a = tasks.create({ ...base, title: 'a' })
    expect(tasks.list().map((t) => t.title)).toEqual(['a', 'b', 'c'])

    tasks.move(a.id, { beforeId: b.id, afterId: c.id })
    expect(tasks.list().map((t) => t.title)).toEqual(['b', 'a', 'c'])

    tasks.move(c.id, { afterId: b.id })
    expect(tasks.list().map((t) => t.title)).toEqual(['c', 'b', 'a'])

    tasks.move(c.id, { beforeId: a.id })
    expect(tasks.list().map((t) => t.title)).toEqual(['b', 'a', 'c'])

    const moved = tasks.move(b.id, { status: 'done' })
    expect(moved.status).toBe('done')
    expect(moved.doneAt).not.toBeNull()
  })

  it('deletes a task with its tag links', () => {
    const { db, tasks, tags, base } = setup()
    const t = tasks.create({ ...base, tags: ['Bug'] })
    tasks.delete(t.id)
    expect(tasks.get(t.id)).toBeNull()
    expect(db.prepare('SELECT COUNT(*) AS n FROM task_tags').get()).toEqual({ n: 0 })
    expect(tags.list()).toEqual([])
  })

  it('counts open tasks per project', () => {
    const { tasks, projects, base } = setup()
    tasks.create(base)
    tasks.create({ ...base, status: 'in_progress' })
    tasks.create({ ...base, status: 'done' })
    expect(projects.list()[0]?.openTaskCount).toBe(2)
  })
})

describe('task colour and icon', () => {
  it('stores, keeps on partial updates and clears colour and icon', () => {
    const { tasks, base } = setup()
    const t = tasks.create({ ...base, color: 'violet', icon: 'rocket' })
    expect(t).toMatchObject({ color: 'violet', icon: 'rocket' })
    expect(tasks.update(t.id, { title: 'x' })).toMatchObject({ color: 'violet', icon: 'rocket' })
    expect(tasks.move(t.id, { status: 'done' })).toMatchObject({ color: 'violet', icon: 'rocket' })
    expect(tasks.update(t.id, { color: null, icon: null })).toMatchObject({ color: null, icon: null })
  })

  it('defaults to none and rejects unknown keys', () => {
    const { tasks, base } = setup()
    expect(tasks.create(base)).toMatchObject({ color: null, icon: null })
    expect(() => tasks.create({ ...base, color: 'neon' as never })).toThrow()
    expect(() => tasks.create({ ...base, icon: 'unicorn' as never })).toThrow()
  })
})

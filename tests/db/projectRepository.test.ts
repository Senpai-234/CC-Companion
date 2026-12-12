import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../src/main/db/database'
import { createProjectRepository } from '../../src/main/db/repositories/projectRepository'

function setup() {
  const db = openDatabase(':memory:')
  const repo = createProjectRepository(db, () => new Date('2026-12-12T10:00:00.000Z'))
  return { db, repo }
}

describe('projectRepository', () => {
  it('creates a manual idea-only project', () => {
    const { repo } = setup()
    const p = repo.create({ name: '  Meine App  ' })
    expect(p).toMatchObject({
      name: 'Meine App',
      path: null,
      source: 'manual',
      archived: false,
      createdAt: '2026-12-12T10:00:00.000Z'
    })
    expect(repo.get(p.id)).toEqual(p)
  })

  it('rejects empty names', () => {
    const { repo } = setup()
    expect(() => repo.create({ name: '   ' })).toThrow()
  })

  it('rejects duplicate paths', () => {
    const { repo } = setup()
    repo.create({ name: 'A', path: 'c:/dev/a' })
    expect(() => repo.create({ name: 'B', path: 'c:/dev/a' })).toThrow(/schon ein Projekt/)
  })

  it('lists projects sorted by name with open task counts, hiding archived ones', () => {
    const { db, repo } = setup()
    const b = repo.create({ name: 'beta' })
    const a = repo.create({ name: 'Alpha' })
    const c = repo.create({ name: 'Gamma' })
    db.prepare('UPDATE projects SET archived = 1 WHERE id = ?').run(c.id)

    const insertTask = db.prepare(
      "INSERT INTO tasks (id, project_id, title, status, created_at, updated_at) VALUES (?, ?, 't', ?, 'x', 'x')"
    )
    insertTask.run('t1', b.id, 'open')
    insertTask.run('t2', b.id, 'in_progress')
    insertTask.run('t3', b.id, 'done')
    insertTask.run('t4', a.id, 'done')

    const list = repo.list()
    expect(list.map((p) => [p.name, p.openTaskCount])).toEqual([
      ['Alpha', 0],
      ['beta', 2]
    ])
  })
})

describe('projectRepository paths', () => {
  it('normalizes the folder path and rejects the same folder in another spelling', () => {
    const { repo } = setup()
    const p = repo.create({ name: 'A', path: 'C:\\Dev\\App\\' })
    expect(p.path).toBe('c:/dev/app')
    expect(() => repo.create({ name: 'B', path: '/c/dev/app' })).toThrow(/schon ein Projekt/)
  })
})

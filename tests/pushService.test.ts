import { describe, expect, it, vi } from 'vitest'
import { openDatabase } from '../src/main/db/database'
import { createSettingsRepository } from '../src/main/db/repositories/settingsRepository'
import { createPushService, randomTopic } from '../src/main/notifications/pushService'
import { pushSettingsSchema } from '../src/shared/pushSettings'

function setup() {
  const repo = createSettingsRepository(openDatabase(':memory:'))
  const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))
  return { repo, fetchImpl, push: createPushService(repo, fetchImpl as unknown as typeof fetch) }
}

describe('push service', () => {
  it('creates a long random topic once and keeps it', () => {
    const { push } = setup()
    const first = push.get()
    expect(first.enabled).toBe(false)
    expect(first.topic.length).toBeGreaterThanOrEqual(24)
    expect(pushSettingsSchema.safeParse(first).success).toBe(true)
    expect(push.get().topic).toBe(first.topic)
  })

  it('random topics are valid and distinct', () => {
    const a = randomTopic()
    expect(a).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
    expect(randomTopic()).not.toBe(a)
  })

  it('repairs broken stored settings but keeps valid fields', () => {
    const { repo, push } = setup()
    repo.set('push', { enabled: true, server: 'not a url', topic: 'mytopic' })
    const s = push.get()
    expect(s.topic).toBe('mytopic')
    expect(pushSettingsSchema.safeParse(s).success).toBe(true)
  })

  it('rejects invalid settings on save', () => {
    const { push } = setup()
    expect(() => push.save({ ...push.get(), topic: 'has space' })).toThrow()
    const saved = push.save({ ...push.get(), enabled: true })
    expect(push.get().enabled).toBe(saved.enabled)
  })

  it('test message uses the given (unsaved) settings', async () => {
    const { push, fetchImpl } = setup()
    await push.test({ ...push.get(), topic: 'other_topic' })
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body.topic).toBe('other_topic')
    expect(push.get().topic).not.toBe('other_topic')
  })
})

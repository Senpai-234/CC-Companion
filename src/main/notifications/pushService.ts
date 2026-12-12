import { randomBytes } from 'node:crypto'
import { defaultPushSettings, pushSettingsSchema, type PushSettings } from '@shared/pushSettings'
import type { SettingsRepository } from '../db/repositories/settingsRepository'
import { sendNtfy, type PushMessage } from './ntfy'

const KEY = 'push'

/** Long random topic: on ntfy.sh the topic name is the only secret (spec 8.1). */
export function randomTopic(): string {
  return `cc-${randomBytes(18).toString('base64url')}`
}

/** Loads, stores and tests the phone push settings. */
export function createPushService(settings: SettingsRepository, fetchImpl: typeof fetch = fetch) {
  const load = (): PushSettings => {
    const stored = settings.get<unknown>(KEY)
    const parsed = pushSettingsSchema.safeParse(stored)
    if (parsed.success) return parsed.data
    // Keep each stored field that is still valid, fill the rest with defaults.
    const value: Record<string, unknown> = defaultPushSettings(randomTopic())
    if (typeof stored === 'object' && stored) {
      for (const [key, field] of Object.entries(pushSettingsSchema.shape)) {
        const r = field.safeParse((stored as Record<string, unknown>)[key])
        if (r.success) value[key] = r.data
      }
    }
    settings.set(KEY, value)
    return value as PushSettings
  }

  return {
    get: load,
    save(input: unknown): PushSettings {
      const value = pushSettingsSchema.parse(input)
      settings.set(KEY, value)
      return value
    },
    send(msg: PushMessage, override?: PushSettings): Promise<void> {
      return sendNtfy(override ?? load(), msg, fetchImpl)
    },
    async test(input: unknown): Promise<void> {
      const value = pushSettingsSchema.parse(input)
      await sendNtfy(
        value,
        {
          title: 'CC Companion: Testnachricht',
          message: 'Push-Nachrichten funktionieren. Du wirst benachrichtigt, wenn Claude fertig ist oder dich braucht.',
          priority: 3,
          tags: ['tada']
        },
        fetchImpl
      )
    }
  }
}

export type PushService = ReturnType<typeof createPushService>

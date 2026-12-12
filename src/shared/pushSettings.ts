import { z } from 'zod'

/** Push notifications to the phone via ntfy (spec 8.1). */
export const pushSettingsSchema = z.object({
  enabled: z.boolean(),
  server: z
    .string()
    .trim()
    .url('Bitte eine gültige Server-Adresse angeben')
    .refine((u) => /^https?:\/\//.test(u), 'Server muss mit http(s):// beginnen'),
  topic: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,64}$/, 'Topic: nur Buchstaben, Ziffern, - und _ (max. 64 Zeichen)'),
  token: z.string().trim().max(200),
  onWaiting: z.boolean(),
  onDone: z.boolean(),
  onError: z.boolean(),
  onlyWhenAway: z.boolean()
})

export type PushSettings = z.infer<typeof pushSettingsSchema>

export const DEFAULT_NTFY_SERVER = 'https://ntfy.sh'

export function defaultPushSettings(topic: string): PushSettings {
  return {
    enabled: false,
    server: DEFAULT_NTFY_SERVER,
    topic,
    token: '',
    onWaiting: true,
    onDone: true,
    onError: true,
    onlyWhenAway: true
  }
}

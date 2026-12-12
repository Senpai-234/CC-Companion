import type { PushSettings } from '@shared/pushSettings'

export interface PushMessage {
  title: string
  message: string
  /** ntfy priority 1-5 */
  priority: number
  tags: string[]
}

/**
 * Publishes via ntfy's JSON API (POST to the server root), which handles
 * umlauts in titles, unlike plain HTTP headers.
 */
export async function sendNtfy(
  settings: Pick<PushSettings, 'server' | 'topic' | 'token'>,
  msg: PushMessage,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (settings.token) headers['Authorization'] = `Bearer ${settings.token}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)
  try {
    const res = await fetchImpl(settings.server.replace(/\/+$/, ''), {
      method: 'POST',
      headers,
      body: JSON.stringify({ topic: settings.topic, ...msg }),
      signal: controller.signal
    })
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 200)
      throw new Error(`ntfy antwortet mit ${res.status}${text ? `: ${text}` : ''}`)
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('ntfy-Server antwortet nicht (Zeitüberschreitung).')
    throw err
  } finally {
    clearTimeout(timer)
  }
}

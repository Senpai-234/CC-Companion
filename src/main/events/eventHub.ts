import type { HookEnvelope } from '@shared/ccEvents'
import type { CcRepository } from '../db/repositories/ccRepository'
import { broadcast } from '../ipc/broadcast'
import { consumeTestEvent } from '../hooks/connectionTest'

const BATCH_MS = 250

/**
 * Stores incoming hook events and tells the windows about it, bundled every
 * 250 ms so the UI stays smooth when Claude Code fires many tool events (spec 5.5).
 */
export function createEventHub(cc: CcRepository) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let projectsChanged = false
  const sessionIds = new Set<string>()

  const flush = () => {
    timer = null
    broadcast('cc:changed', { sessionIds: [...sessionIds] })
    if (projectsChanged) broadcast('data:changed', { scopes: ['projects'] })
    sessionIds.clear()
    projectsChanged = false
  }

  return {
    handle(envelope: HookEnvelope): void {
      if (consumeTestEvent(envelope)) return
      const result = cc.ingest(envelope)
      if (!result) return
      sessionIds.add(result.sessionId)
      // A new project or a status change moves the sidebar dot.
      if (result.projectCreated || result.statusChanged) projectsChanged = true
      timer ??= setTimeout(flush, BATCH_MS)
    },

    handleMany(envelopes: HookEnvelope[]): void {
      for (const e of envelopes) {
        try {
          this.handle(e)
        } catch (err) {
          console.error('[events] skipped queued event:', err)
        }
      }
    }
  }
}

export type EventHub = ReturnType<typeof createEventHub>

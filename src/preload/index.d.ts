import type { CompanionApi } from '../shared/api'

declare global {
  interface Window {
    api: CompanionApi
  }
}

export {}

import { create } from 'zustand'
import type { AppInfo, ProjectSummary } from '@shared/types'
import type { CreateProjectInput } from '@shared/schemas'

/** null = "Alle Projekte" */
export type ProjectSelection = string | null
export type ContentTab = 'ideas' | 'claude'

interface AppState {
  appInfo: AppInfo | null
  projects: ProjectSummary[]
  selectedProjectId: ProjectSelection
  activeTab: ContentTab
  loadError: string | null

  init: () => Promise<void>
  refreshProjects: () => Promise<void>
  createProject: (input: CreateProjectInput) => Promise<void>
  selectProject: (id: ProjectSelection) => void
  setActiveTab: (tab: ContentTab) => void
}

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  projects: [],
  selectedProjectId: null,
  activeTab: 'ideas',
  loadError: null,

  init: async () => {
    try {
      const [appInfo, projects] = await Promise.all([window.api.app.getInfo(), window.api.projects.list()])
      set({ appInfo, projects, loadError: null })
    } catch (err) {
      set({ loadError: err instanceof Error ? err.message : String(err) })
    }
  },

  refreshProjects: async () => {
    set({ projects: await window.api.projects.list() })
  },

  createProject: async (input) => {
    const project = await window.api.projects.create(input)
    await get().refreshProjects()
    set({ selectedProjectId: project.id })
  },

  selectProject: (id) => set({ selectedProjectId: id }),
  setActiveTab: (tab) => set({ activeTab: tab })
}))

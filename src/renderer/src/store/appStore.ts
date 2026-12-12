import { create } from 'zustand'
import type { AppInfo, CcSession, DataScope, ProjectSummary, Tag, Task, TaskPriority } from '@shared/types'
import type { CreateProjectInput } from '@shared/schemas'

/** null = "Alle Projekte" */
export type ProjectSelection = string | null
export type ContentTab = 'ideas' | 'claude'
export type MainView = 'projects' | 'settings'
export type IdeasView = 'grouped' | 'list'

export interface IdeasFilter {
  search: string
  priorities: TaskPriority[]
  tagIds: string[]
  showDone: boolean
}

interface AppState {
  appInfo: AppInfo | null
  projects: ProjectSummary[]
  tasks: Task[]
  tags: Tag[]
  ccSessions: CcSession[]
  selectedProjectId: ProjectSelection
  activeTab: ContentTab
  mainView: MainView
  ideasView: IdeasView
  filter: IdeasFilter
  loadError: string | null

  init: () => Promise<void>
  refresh: (scopes?: DataScope[]) => Promise<void>
  refreshSessions: () => Promise<void>
  createProject: (input: CreateProjectInput) => Promise<void>
  selectProject: (id: ProjectSelection) => void
  setActiveTab: (tab: ContentTab) => void
  setMainView: (view: MainView) => void
  setIdeasView: (view: IdeasView) => void
  setFilter: (patch: Partial<IdeasFilter>) => void
  resetFilter: () => void
}

const EMPTY_FILTER: IdeasFilter = { search: '', priorities: [], tagIds: [], showDone: false }
const VIEW_KEY = 'ideas-view'

function loadTasks(state: Pick<AppState, 'selectedProjectId' | 'filter'>): Promise<Task[]> {
  const { filter, selectedProjectId } = state
  return window.api.tasks.list({
    projectId: selectedProjectId ?? undefined,
    statuses: filter.showDone ? undefined : ['open', 'in_progress'],
    priorities: filter.priorities,
    tagIds: filter.tagIds,
    search: filter.search
  })
}

let searchTimer: ReturnType<typeof setTimeout> | undefined

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  projects: [],
  tasks: [],
  tags: [],
  ccSessions: [],
  selectedProjectId: null,
  activeTab: 'ideas',
  mainView: 'projects',
  ideasView: localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grouped',
  filter: EMPTY_FILTER,
  loadError: null,

  init: async () => {
    try {
      const [appInfo, projects, tags, tasks, ccSessions] = await Promise.all([
        window.api.app.getInfo(),
        window.api.projects.list(),
        window.api.tags.list(),
        loadTasks(get()),
        window.api.cc.sessions()
      ])
      set({ appInfo, projects, tags, tasks, ccSessions, loadError: null })
    } catch (err) {
      set({ loadError: err instanceof Error ? err.message : String(err) })
    }
  },

  refresh: async (scopes = ['projects', 'tasks', 'tags']) => {
    const [projects, tags, tasks] = await Promise.all([
      scopes.includes('projects') ? window.api.projects.list() : undefined,
      scopes.includes('tags') ? window.api.tags.list() : undefined,
      scopes.includes('tasks') ? loadTasks(get()) : undefined
    ])
    set((s) => {
      const nextTags = tags ?? s.tags
      // Drop filter entries for tags that no longer exist.
      const tagIds = s.filter.tagIds.filter((id) => nextTags.some((t) => t.id === id))
      return {
        projects: projects ?? s.projects,
        tags: nextTags,
        tasks: tasks ?? s.tasks,
        filter: tagIds.length === s.filter.tagIds.length ? s.filter : { ...s.filter, tagIds }
      }
    })
  },

  refreshSessions: async () => {
    set({ ccSessions: await window.api.cc.sessions() })
  },

  createProject: async (input) => {
    const project = await window.api.projects.create(input)
    set({ selectedProjectId: project.id })
    await get().refresh()
  },

  selectProject: (id) => {
    set({ selectedProjectId: id, mainView: 'projects' })
    void get().refresh(['tasks'])
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setMainView: (view) => set({ mainView: view }),

  setIdeasView: (view) => {
    localStorage.setItem(VIEW_KEY, view)
    set({ ideasView: view })
  },

  setFilter: (patch) => {
    set((s) => ({ filter: { ...s.filter, ...patch } }))
    clearTimeout(searchTimer)
    // Debounce typing in the search box; apply other filters immediately.
    const delay = Object.keys(patch).length === 1 && 'search' in patch ? 150 : 0
    searchTimer = setTimeout(() => void get().refresh(['tasks']), delay)
  },

  resetFilter: () => get().setFilter({ ...EMPTY_FILTER })
}))

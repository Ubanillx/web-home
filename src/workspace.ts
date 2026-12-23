import { canEmbed, isSite, type SharedDirectory, type Site } from '@/config/sites'

export type Workspace = SharedDirectory & {
  tabs: string[]
  active: string | null
}

const storageKey = 'web-home:v2'

export function applyDirectory(state: Workspace, directory: SharedDirectory): Workspace {
  const ids = new Set(directory.sites.map((site) => site.id))
  const temporary = state.sites.filter((site) => site.temporary && !ids.has(site.id))
  const sites = [...directory.sites, ...temporary]
  const available = new Set(sites.filter(canEmbed).map((site) => site.id))
  const tabs = state.tabs.filter((id) => available.has(id))
  const active = state.active && tabs.includes(state.active) ? state.active : null
  return keepTabs({ ...directory, sites, tabs, active })
}

export function readWorkspace(directory: SharedDirectory): Workspace {
  try {
    const saved = JSON.parse(
      localStorage.getItem(storageKey) ?? localStorage.getItem('web-home:v1') ?? '{}',
    )
    const sites: Site[] = Array.isArray(saved.sites)
      ? saved.sites.filter((site: unknown) => isSite(site) && site.temporary)
      : []
    const tabs = Array.isArray(saved.tabs) ? [...new Set<string>(saved.tabs)] : []
    return applyDirectory({ ...directory, sites, tabs, active: saved.active }, directory)
  } catch {
    return { ...directory, tabs: [], active: null }
  }
}

export function saveWorkspace({ sites, tabs, active }: Workspace) {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ tabs, active, sites: sites.filter((site) => site.temporary) }),
    )
  } catch {
    // The session still works in browsers that disable local storage.
  }
}

export function closeTab(state: Workspace, id: string) {
  const tabs = state.tabs.filter((tab) => tab !== id)
  const index = state.tabs.indexOf(id)
  const active = state.active === id ? (tabs[index] ?? tabs[index - 1] ?? null) : state.active
  return keepTabs(state, tabs, active)
}

export function keepTabs(state: Workspace, tabs = state.tabs, active = state.active) {
  const sites = state.sites.some((site) => site.temporary)
    ? state.sites.filter((site) => !site.temporary || tabs.includes(site.id))
    : state.sites
  return { ...state, sites, tabs, active }
}

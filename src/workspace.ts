import { canEmbed, defaultSites, validUrl, type Site } from '@/config/sites'

export type Workspace = {
  sites: Site[]
  tabs: string[]
  active: string | null
  theme: 'light' | 'dark'
}

const storageKey = 'web-home:v1'
export const initialWorkspace: Workspace = {
  sites: defaultSites,
  tabs: [],
  active: null,
  theme: 'dark',
}

function isSite(value: unknown): value is Site {
  if (!value || typeof value !== 'object') return false
  const site = value as Partial<Site>
  return (
    typeof site.id === 'string' &&
    /^[\w-]+$/.test(site.id) &&
    typeof site.name === 'string' &&
    !!site.name.trim() &&
    typeof site.group === 'string' &&
    !!site.group.trim() &&
    (site.groups === undefined ||
      (Array.isArray(site.groups) &&
        site.groups.length > 0 &&
        site.groups.every((item) => typeof item === 'string' && !!item.trim()))) &&
    typeof site.url === 'string' &&
    validUrl(site.url) &&
    (site.mode === 'iframe' || site.mode === 'external') &&
    (site.favicon === undefined || (typeof site.favicon === 'string' && validUrl(site.favicon))) &&
    (site.temporary === undefined || typeof site.temporary === 'boolean') &&
    (site.embeddable === undefined || typeof site.embeddable === 'boolean') &&
    [site.host, site.description].every((field) => field === undefined || typeof field === 'string')
  )
}

export function readWorkspace(): Workspace {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}')
    const sites: Site[] = saved.sites ?? defaultSites
    if (!Array.isArray(sites) || !sites.every(isSite)) return initialWorkspace
    const legacyMap: Record<string, string> = {
      研发与构建: '开发',
      研发: '开发',
      监控与运维: '运维',
      基础设施: '运维',
      设施: '运维',
      文档与协作: '业务',
      协作: '业务',
    }
    const mapGroup = (name: string) => legacyMap[name] ?? name
    const migrated =
      sites === defaultSites
        ? sites
        : sites.map((site) => {
            const mappedGroups = [
              ...new Set((site.groups?.length ? site.groups : [site.group]).map(mapGroup)),
            ]
            return {
              ...site,
              group: mappedGroups[0]!,
              groups: mappedGroups,
            }
          })
    const ids = new Map(migrated.map((site) => [site.id, canEmbed(site)]))
    if (ids.size !== sites.length) return initialWorkspace
    const tabs = Array.isArray(saved.tabs)
      ? [...new Set<string>(saved.tabs)].filter((id) => ids.get(id))
      : []
    return keepTabs({
      sites: migrated,
      tabs,
      active: tabs.includes(saved.active) ? saved.active : null,
      theme: saved.theme === 'light' ? 'light' : 'dark',
    })
  } catch {
    return initialWorkspace
  }
}

export function saveWorkspace(workspace: Workspace) {
  try {
    const sites = workspace.sites === defaultSites ? undefined : workspace.sites
    localStorage.setItem(storageKey, JSON.stringify({ ...workspace, sites }))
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

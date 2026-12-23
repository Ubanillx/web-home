export type Site = {
  id: string
  name: string
  url: string
  group: string
  groups?: string[]
  host?: string
  description?: string
  favicon?: string
  embeddable?: boolean
  temporary?: boolean
  mode: 'iframe' | 'external'
}

export const groups = ['业务', '开发', '运维', '外站']

export function siteGroups(site: Pick<Site, 'group' | 'groups'>): string[] {
  const list = site.groups?.length ? site.groups : [site.group]
  const unique = [...new Set(list.map((item) => item.trim()).filter(Boolean))]
  return unique.length ? unique : [groups[0]!]
}

export type SharedDirectory = {
  revision: number
  sites: Site[]
}

export function isSite(value: unknown): value is Site {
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

export function isDirectory(value: unknown): value is SharedDirectory {
  if (!value || typeof value !== 'object') return false
  const { revision, sites } = value as Partial<SharedDirectory>
  return (
    typeof revision === 'number' &&
    Number.isSafeInteger(revision) &&
    revision >= 0 &&
    Array.isArray(sites) &&
    sites.every((site) => isSite(site) && !site.temporary) &&
    new Set(sites.map((site) => site.id)).size === sites.length
  )
}

export function validUrl(value: string) {
  if (!/^(https?:\/\/[^/]|\/(?!\/))/i.test(value) || /[\s\\]/.test(value)) return false
  if (!URL.canParse(value, 'http://localhost')) return false
  const address = new URL(value, 'http://localhost')
  return !address.username && !address.password
}

export function hostName(site: Site) {
  return site.host || (site.url.startsWith('/') ? site.url : new URL(site.url).host)
}

export function matches(site: Site, query: string) {
  return [site.name, ...siteGroups(site), site.url, hostName(site), site.description].some(
    (value) => value?.toLowerCase().includes(query.trim().toLowerCase()),
  )
}

export function openWindow(site: Site) {
  window.open(site.url, '_blank', 'noopener,noreferrer')
}

export function normalizeUrl(input: string) {
  const value = input.trim()
  if (validUrl(value)) return value
  if (!/^(?:localhost|[\w-]+(?:\.[\w-]+)+|[\w-]+:\d+|\[[\da-f:]+\])(?=[:/?#]|$)/i.test(value))
    return ''
  const url = 'http://' + value
  return validUrl(url) ? url : ''
}

export function canEmbed(site: Site) {
  return site.mode === 'iframe' && site.embeddable !== false
}

export function siteIcon(site: Pick<Site, 'url' | 'favicon'>) {
  if (site.favicon) return site.favicon
  if (site.url.startsWith('/')) return undefined
  return new URL('/favicon.ico', site.url).href
}

export function createId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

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

export const defaultSites: Site[] = [
  {
    id: 'jenkins',
    name: 'Jenkins CI',
    group: '开发',
    groups: ['开发', '运维'],
    description: '持续集成与自动化构建',
    host: 'ci.intra.example.com',
    url: '/demo/jenkins.html',
    favicon: '/demo/icons/jenkins.svg',
    mode: 'iframe',
  },
  {
    id: 'gitlab',
    name: 'GitLab 代码库',
    group: '开发',
    groups: ['开发'],
    description: '代码托管与合并请求',
    host: 'git.intra.example.com',
    url: '/demo/gitlab.html',
    favicon: '/demo/icons/gitlab.svg',
    mode: 'iframe',
  },
  {
    id: 'grafana',
    name: 'Grafana 监控大盘',
    group: '运维',
    groups: ['运维'],
    description: '服务指标与告警趋势',
    host: 'grafana.intra.example.com',
    url: '/demo/grafana.html',
    favicon: '/demo/icons/grafana.svg',
    mode: 'iframe',
  },
  {
    id: 'release',
    name: '发布审批台',
    group: '业务',
    groups: ['业务', '运维'],
    description: '变更审核与上线记录',
    host: 'release.intra.example.com',
    url: '/demo/release.html',
    favicon: '/demo/icons/release.svg',
    mode: 'iframe',
  },
  {
    id: 'confluence',
    name: 'Confluence 知识库',
    group: '业务',
    groups: ['业务'],
    description: '团队文档与技术规范',
    host: 'wiki.intra.example.com',
    url: '/demo/confluence.html',
    favicon: '/demo/icons/confluence.svg',
    mode: 'iframe',
  },
  {
    id: 'jira',
    name: 'Jira 项目看板',
    group: '业务',
    groups: ['业务'],
    description: '需求排期与缺陷跟踪',
    host: 'jira.intra.example.com',
    url: '/demo/jira.html',
    favicon: '/demo/icons/jira.svg',
    mode: 'iframe',
  },
  {
    id: 'harbor',
    name: 'Harbor 镜像仓库',
    group: '运维',
    groups: ['运维'],
    description: '容器镜像与版本管理',
    host: 'harbor.intra.example.com',
    url: '/demo/harbor.html',
    favicon: '/demo/icons/harbor.svg',
    mode: 'iframe',
  },
  {
    id: 'cmdb',
    name: 'CMDB 资产台账',
    group: '运维',
    groups: ['运维'],
    description: '主机资产与配置清单',
    host: 'cmdb.intra.example.com',
    url: '/demo/cmdb.html',
    favicon: '/demo/icons/cmdb.svg',
    mode: 'iframe',
  },
]

export function validUrl(value: string) {
  if (!/^(https?:\/\/[^/]|\/(?!\/))/i.test(value) || /[\s\\]/.test(value)) return false
  if (!URL.canParse(value, window.location.origin)) return false
  const address = new URL(value, window.location.origin)
  return !address.username && !address.password
}

export function hostName(site: Site) {
  return site.host || new URL(site.url, window.location.origin).host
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
  const address = new URL(site.url, location.origin)
  if (address.origin === location.origin) {
    return defaultSites.find((item) => item.url === address.pathname)?.favicon
  }
  return new URL('/favicon.ico', address).href
}

export function createId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

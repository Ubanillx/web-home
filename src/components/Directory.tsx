import { useState } from 'react'
import {
  CheckIcon,
  Cross2Icon,
  ExternalLinkIcon,
  GlobeIcon,
  MagnifyingGlassIcon,
  Pencil1Icon,
  PlusIcon,
  StackIcon,
} from '@radix-ui/react-icons'
import {
  canEmbed,
  groups,
  hostName,
  matches,
  normalizeUrl,
  openWindow,
  siteGroups,
  type Site,
} from '@/config/sites'
import { LanScannerDialog, type DiscoveredSite } from './LanScannerDialog'
import { SiteBadge } from './SiteBadge'
import { SiteEditor } from './SiteEditor'
import { SitePreview } from './SitePreview'
import { TopmaxLogo } from './TopmaxLogo'

type Props = {
  sites: Site[]
  tabs: string[]
  editor: Site | 'new' | null
  setEditor: (value: Site | 'new' | null) => void
  hidden: boolean
  openSite: (site: Site) => void
  openTabs: (sites: Site[]) => void
  saveError: string
  stale: boolean
  save: (site: Site) => Promise<boolean>
  addSites: (sites: Site[]) => void
  remove: (id: string) => Promise<boolean>
  openAddress: (url: string) => void
}

export function Directory({
  sites,
  tabs,
  editor,
  setEditor,
  hidden,
  openSite,
  openTabs,
  stale,
  saveError,
  save,
  addSites,
  remove,
  openAddress,
}: Props) {
  const [query, setQuery] = useState('')
  const [selectedGroups, setSelectedGroups] = useState<string[]>([])
  const [scannerOpen, setScannerOpen] = useState(false)
  const names = [...new Set([...groups, ...sites.flatMap((site) => siteGroups(site))])]
  const activeGroups = selectedGroups.filter((name) => names.includes(name))
  const filtered = sites.filter(
    (site) =>
      (!activeGroups.length || siteGroups(site).some((name) => activeGroups.includes(name))) &&
      matches(site, query),
  )
  const embeddableFiltered = filtered.filter(canEmbed)
  const allOpened =
    embeddableFiltered.length > 0 && embeddableFiltered.every((site) => tabs.includes(site.id))
  const openAllLabel = allOpened
    ? '已全部打开'
    : query.trim() || activeGroups.length > 0
      ? `打开 (${filtered.length})`
      : '全部打开'
  const address = normalizeUrl(query)
  function clear() {
    setQuery('')
    setSelectedGroups([])
  }
  function toggleGroup(name: string) {
    if (!name) {
      setSelectedGroups([])
      return
    }
    setSelectedGroups((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name],
    )
  }
  function openDiscovered(item: DiscoveredSite) {
    if (!item.embeddable) {
      window.open(item.url, '_blank', 'noopener,noreferrer')
      return
    }
    openAddress(item.url)
  }
  return (
    <section id="home" className="directory" role="tabpanel" aria-label="首页" hidden={hidden}>
      <header className="filters">
        <h1 className="brand-heading">
          <span className="sr-only">TOPMAX</span>
          <TopmaxLogo className="brand-wordmark" />
          <span className="brand-divider" aria-hidden="true" />
          <span className="brand-title">网址导航</span>
        </h1>
        <form
          role="search"
          className="search"
          onSubmit={(event) => {
            event.preventDefault()
            if (address) {
              openAddress(address)
              setQuery('')
            } else if (filtered[0] && query.trim()) openSite(filtered[0])
          }}
        >
          <MagnifyingGlassIcon />
          <input
            aria-label="搜索网站"
            placeholder="搜索网站，或输入网址直接打开"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="icon"
              aria-label="清空搜索"
              onClick={() => setQuery('')}
            >
              <Cross2Icon />
            </button>
          )}
        </form>
        <button className="action secondary" onClick={() => setScannerOpen(true)}>
          <GlobeIcon />
          扫描局域网
        </button>
        <button className="action secondary" onClick={() => setEditor('new')}>
          <PlusIcon />
          添加网站
        </button>
        <button
          className={allOpened ? 'action secondary opened-all' : 'action primary'}
          disabled={!filtered.length}
          onClick={() => openTabs(filtered)}
        >
          {allOpened ? <CheckIcon /> : <StackIcon />}
          {openAllLabel}
        </button>
      </header>
      <nav className="categories" aria-label="分类筛选">
        <button
          className="category-all"
          aria-pressed={activeGroups.length === 0}
          onClick={() => toggleGroup('')}
        >
          全部
        </button>
        {names.map((name) => {
          const selected = activeGroups.includes(name)
          return (
            <button
              key={name}
              className="category-item"
              aria-pressed={selected}
              onClick={() => toggleGroup(name)}
            >
              {selected && <CheckIcon className="category-check" />}
              {name}
            </button>
          )
        })}
      </nav>
      {!filtered.length && (
        <div className="empty">
          {address ? (
            <button
              className="action secondary"
              onClick={() => {
                openAddress(address)
                setQuery('')
              }}
            >
              打开 <span className="truncate">{address}</span>
            </button>
          ) : (
            <>
              <p>{sites.length ? '没有找到相关网站' : '暂无网站'}</p>
              {(query || activeGroups.length > 0) && (
                <button className="action secondary" onClick={clear}>
                  清空筛选
                </button>
              )}
            </>
          )}
        </div>
      )}
      <div className="gallery">
        {filtered.map((site) => (
          <article key={site.id} data-site-id={site.id} data-open={tabs.includes(site.id)}>
            {!hidden && <SitePreview key={site.url} site={site} />}
            <div className="card-footer">
              <button
                className="caption"
                aria-label={site.name}
                title={site.url}
                onClick={() => openSite(site)}
              >
                <SiteBadge site={site} />
                <strong className="truncate">{site.name}</strong>
                <code className="truncate">{hostName(site)}</code>
                {tabs.includes(site.id) && (
                  <span className="opened">
                    <span className="dot" />
                    已打开
                  </span>
                )}
              </button>
              <div className="card-actions">
                <button
                  className="icon edit-site"
                  aria-label={'编辑 ' + site.name}
                  title="编辑"
                  onClick={() => setEditor(site)}
                >
                  <Pencil1Icon />
                </button>
                <button
                  className="icon new-window"
                  aria-label={'新窗口打开 ' + site.name}
                  title="新窗口打开"
                  onClick={() => openWindow(site)}
                >
                  <ExternalLinkIcon />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <LanScannerDialog
        sites={sites}
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onAddSites={addSites}
        onOpenUrl={openDiscovered}
      />
      {editor && (
        <SiteEditor
          site={editor === 'new' ? undefined : editor}
          groups={names}
          selectedGroups={activeGroups}
          close={() => setEditor(null)}
          stale={stale}
          saveError={saveError}
          save={async (site) => {
            if (!(await save(site))) return false
            setQuery('')
            const savedGroups = siteGroups(site)
            if (activeGroups.length && !savedGroups.some((item) => activeGroups.includes(item))) {
              setSelectedGroups([savedGroups[0]!])
            } else if (!activeGroups.length && savedGroups.some((item) => !names.includes(item))) {
              setSelectedGroups([savedGroups[0]!])
            }
            requestAnimationFrame(() =>
              document
                .querySelector(`[data-site-id="${site.id}"]`)
                ?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }),
            )
            return true
          }}
          remove={async (id) => {
            if (!(await remove(id))) return false
            clear()
            return true
          }}
        />
      )}
    </section>
  )
}

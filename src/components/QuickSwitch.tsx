import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Dialog } from '@radix-ui/themes'
import { CheckIcon, ExternalLinkIcon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import { canEmbed, hostName, matches, siteGroups, type Site } from '@/config/sites'
import { SiteBadge } from './SiteBadge'

type Props = {
  sites: Site[]
  opened: Site[]
  close: () => void
  choose: (site: Site) => void
  active: string | null
  home: () => void
}

export function QuickSwitch({ sites, opened, close, choose, active, home }: Props) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [trigger] = useState(() => document.activeElement)
  const list = useRef<HTMLDivElement>(null)
  const tabs = opened.filter((site) => matches(site, query))
  const others = sites.filter((site) => !opened.includes(site) && matches(site, query))
  const showHome = '首页 导航首页 home'.includes(query.trim().toLowerCase())
  const results = [...(showHome ? [null] : []), ...tabs, ...others]
  const selected = results[index]
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [selected])

  function pick(site: Site | null) {
    if (site) choose(site)
    else home()
    close()
  }
  function onKeyDown(event: KeyboardEvent) {
    if (selected === undefined || event.nativeEvent.isComposing) return
    if (event.key === 'Enter') pick(selected)
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setIndex((index + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
    }
  }
  const currentMark = (
    <span className="current-mark">
      <CheckIcon />
      当前
    </span>
  )
  function section(title: string, items: Site[]) {
    if (!items.length) return null
    return (
      <div role="group" aria-label={title}>
        <h3>{title}</h3>
        {items.map((site) => (
          <button
            key={site.id}
            id={'switch-' + site.id}
            role="option"
            tabIndex={-1}
            aria-current={site.id === active ? 'page' : undefined}
            aria-selected={site === selected}
            onClick={() => pick(site)}
          >
            <SiteBadge site={site} />
            <span className="option-text">
              <span className="truncate">{site.name}</span>
              <span className="option-meta">
                <span className="truncate">{siteGroups(site).join(' / ')}</span>
                <code className="truncate">{hostName(site)}</code>
              </span>
            </span>
            {site.id === active && currentMark}
            {!canEmbed(site) && !opened.includes(site) && (
              <ExternalLinkIcon aria-label="新窗口打开" />
            )}
          </button>
        ))}
      </div>
    )
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Content
        className="sheet switcher"
        maxWidth="540px"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (trigger instanceof HTMLElement && trigger !== document.body && trigger.offsetWidth) {
            trigger.focus()
            return
          }
          const target =
            document.querySelector<HTMLElement>('.capsule .handle') ??
            document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
          target?.focus()
        }}
      >
        <Dialog.Title className="sr-only">快速切换</Dialog.Title>
        <div className="switcher-header">
          <div className="switcher-input">
            <MagnifyingGlassIcon />
            <input
              role="combobox"
              aria-expanded="true"
              aria-label="快速切换网站"
              aria-controls="quick-list"
              aria-autocomplete="list"
              aria-activedescendant={
                selected === null ? 'quick-home' : selected && 'switch-' + selected.id
              }
              placeholder="输入名称、分类或网址"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setIndex(0)
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          <Dialog.Close>
            <button className="esc-close" aria-label="关闭快速切换" title="关闭快速切换 (Esc)">
              <kbd>Esc</kbd>
            </button>
          </Dialog.Close>
        </div>
        <div className="sheet-body" role="listbox" aria-label="网站列表" ref={list} id="quick-list">
          {showHome && (
            <button
              id="quick-home"
              role="option"
              tabIndex={-1}
              aria-current={active === null ? 'page' : undefined}
              aria-selected={selected === null}
              onClick={() => pick(null)}
            >
              <img
                className="brand-home-icon"
                src="/brand/topmax-icon.ico"
                alt=""
                width={16}
                height={16}
              />
              首页{active === null && currentMark}
            </button>
          )}
          {section('已打开', tabs)}
          {section('全部网站', others)}
          {!results.length && <p>没有找到相关网站</p>}
        </div>
        <footer className="switch-hints">
          <kbd>↑↓</kbd> 选择 · <kbd>Enter</kbd> 打开 · <kbd>Esc</kbd> 关闭
        </footer>
      </Dialog.Content>
    </Dialog.Root>
  )
}

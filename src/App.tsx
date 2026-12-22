'use client'

import { useCallback, useEffect, useState } from 'react'
import { useHydrated } from '@/components/useHydrated'
import { Theme } from '@radix-ui/themes'
import { canEmbed, createId, openWindow, siteGroups, type Site } from '@/config/sites'
import { closeTab, keepTabs, initialWorkspace, readWorkspace, saveWorkspace } from '@/workspace'
import { TabBar, FullscreenControls } from '@/components/TabBar'
import { Directory } from '@/components/Directory'
import { SiteFrame } from '@/components/SiteFrame'
import { QuickSwitch } from '@/components/QuickSwitch'
import { BatchFeedback } from '@/components/BatchFeedback'

export default function App() {
  const hydrated = useHydrated()
  if (hydrated && window.frameElement?.hasAttribute('data-workbench-site')) {
    return <p>该网址指向当前导航页本身，请换一个网址。</p>
  }

  // Remount once after hydration so saved tabs and theme initialize together.
  return <Workbench key={hydrated ? 'browser' : 'server'} hydrated={hydrated} />
}

function Workbench({ hydrated }: { hydrated: boolean }) {
  const [state, setState] = useState(hydrated ? readWorkspace : initialWorkspace)
  const [fullscreen, setFullscreen] = useState(false)
  const [quick, setQuick] = useState(false)
  const [editor, setEditor] = useState<Site | 'new' | null>(null)
  const [directoryVersion, setDirectoryVersion] = useState(0)
  const [feedback, setFeedback] = useState<{ message: string } | null>(null)
  const clearFeedback = useCallback(() => setFeedback(null), [])
  const [revisions, setRevisions] = useState<Record<string, number>>({})
  const { sites, tabs, active, theme } = state
  const byId = new Map(sites.map((site) => [site.id, site]))
  const opened = tabs.map((id) => byId.get(id)!)
  const current = active ? byId.get(active) : undefined

  useEffect(() => {
    if (hydrated) saveWorkspace(state)
  }, [hydrated, state])
  const shortcut = useCallback((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')
    ) {
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      setQuick(true)
    }
    if (event.key === 'Escape') setFullscreen(false)
  }, [])
  useEffect(() => {
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [shortcut])

  function select(id: string | null) {
    if (!id) setFullscreen(false)
    setState((prev) => ({ ...prev, active: id }))
  }

  function openTabs(items: Site[]) {
    const targets = items.filter(canEmbed)
    const skipped = items.length - targets.length
    if (skipped) {
      const message = targets.length
        ? `已打开 ${targets.length} 个，另 ${skipped} 个需在新窗口打开`
        : '这些网站仅支持新窗口打开，请逐个点击'
      setFeedback({ message })
    } else {
      setFeedback(null)
    }
    const first = targets[0]
    if (!first) return
    setState((prev) => ({
      ...prev,
      tabs: [...new Set([...prev.tabs, ...targets.map((site) => site.id)])],
      active: first.id,
    }))
  }

  function openSite(site: Site) {
    if (!canEmbed(site)) openWindow(site)
    else if (tabs.includes(site.id)) select(site.id)
    else openTabs([site])
  }

  function openAddress(url: string) {
    const address = new URL(url, location.origin)
    const known = sites.find((site) => new URL(site.url, location.origin).href === address.href)
    if (known) return openSite(known)
    const site: Site = {
      id: createId(),
      url,
      name: address.host,
      group: '开发',
      groups: ['开发'],
      mode: 'iframe',
      temporary: true,
    }
    setState((prev) => ({
      ...prev,
      sites: [...prev.sites, site],
      tabs: [...prev.tabs, site.id],
      active: site.id,
    }))
  }

  function saveSite(site: Site, customFeedback?: string) {
    const existing = byId.get(site.id)
    const isNew = !existing || !!existing.temporary
    const updated = existing
      ? sites.map((item) => (item.id === site.id ? site : item))
      : [...sites, site]
    const next = !canEmbed(site) ? closeTab(state, site.id) : state
    if (!next.active) setFullscreen(false)
    setState({ ...next, sites: updated })
    setFeedback({
      message:
        customFeedback ??
        (isNew
          ? `已添加「${site.name}」到「${siteGroups(site).join('、')}」`
          : `已保存「${site.name}」`),
    })
  }

  function addSites(items: Site[]) {
    if (!items.length) return
    const existing = new Set(
      sites
        .filter((site) => !site.temporary)
        .map((site) => new URL(site.url, location.origin).href.replace(/\/$/, '')),
    )
    const fresh = items.filter((item) => {
      const href = new URL(item.url, location.origin).href.replace(/\/$/, '')
      if (existing.has(href)) return false
      existing.add(href)
      return true
    })
    if (!fresh.length) return
    setState((prev) => ({ ...prev, sites: [...prev.sites, ...fresh] }))
    setFeedback({
      message:
        fresh.length === 1
          ? `已添加「${fresh[0]!.name}」到「${fresh[0]!.group}」`
          : `已添加 ${fresh.length} 个网站`,
    })
  }

  function removeSite(id: string) {
    setState({ ...closeTab(state, id), sites: sites.filter((site) => site.id !== id) })
  }

  function refresh() {
    if (active) setRevisions((prev) => ({ ...prev, [active]: (prev[active] ?? 0) + 1 }))
  }

  return (
    <Theme appearance={theme} accentColor="indigo" grayColor="slate" radius="medium">
      <div className="workbench" data-fullscreen={fullscreen}>
        <TabBar
          opened={opened}
          current={current}
          select={select}
          refresh={refresh}
          fullscreen={fullscreen}
          expand={() => setFullscreen(true)}
          close={(id) => setState((prev) => closeTab(prev, id))}
          closeOthers={() => setState(keepTabs(state, active ? [active] : [], active))}
          closeAll={() => setState(keepTabs(state, [], null))}
          quick={() => setQuick(true)}
          edit={setEditor}
          restore={() => {
            clearFeedback()
            setDirectoryVersion((version) => version + 1)
            setState({ ...initialWorkspace, theme })
          }}
          dark={theme === 'dark'}
          toggleTheme={() => setState({ ...state, theme: theme === 'light' ? 'dark' : 'light' })}
        />
        <main>
          <Directory
            key={directoryVersion}
            sites={sites.filter((site) => !site.temporary)}
            openAddress={openAddress}
            tabs={tabs}
            hidden={!!current}
            openSite={openSite}
            openTabs={openTabs}
            editor={editor}
            setEditor={setEditor}
            save={saveSite}
            addSites={addSites}
            remove={removeSite}
          />
          {opened.map((site) => (
            <SiteFrame
              key={[site.id, revisions[site.id] ?? 0, site.url].join(':')}
              site={site}
              active={site.id === active}
              refresh={refresh}
              shortcut={shortcut}
              makeExternal={() => {
                openWindow(site)
                if (site.temporary) {
                  setState((prev) => closeTab(prev, site.id))
                  return
                }
                saveSite(
                  { ...site, temporary: false, mode: 'external' },
                  `「${site.name}」已设为新窗口打开`,
                )
              }}
            />
          ))}
          {feedback && <BatchFeedback feedback={feedback} clear={clearFeedback} />}
        </main>
        {fullscreen && current && (
          <FullscreenControls
            current={current}
            opened={opened}
            select={select}
            refresh={refresh}
            exit={() => setFullscreen(false)}
          />
        )}
        {quick && (
          <QuickSwitch
            sites={sites}
            opened={opened}
            close={() => setQuick(false)}
            choose={openSite}
            active={active}
            home={() => select(null)}
          />
        )}
      </div>
    </Theme>
  )
}

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useHydrated } from '@/components/useHydrated'
import { useThemePreference } from '@/components/useThemePreference'
import { Theme } from '@radix-ui/themes'
import {
  canEmbed,
  createId,
  openWindow,
  siteGroups,
  isDirectory,
  type SharedDirectory,
  type Site,
} from '@/config/sites'
import { closeTab, keepTabs, applyDirectory, readWorkspace, saveWorkspace } from '@/workspace'
import { TabBar, FullscreenControls } from '@/components/TabBar'
import { Directory } from '@/components/Directory'
import { SiteFrame } from '@/components/SiteFrame'
import { QuickSwitch } from '@/components/QuickSwitch'
import { BatchFeedback } from '@/components/BatchFeedback'

type Props = { initialDirectory: SharedDirectory }
type Change = { sites: Site[] } | { restore: true }

export default function App({ initialDirectory }: Props) {
  const hydrated = useHydrated()
  if (hydrated && window.frameElement?.hasAttribute('data-workbench-site')) {
    return <p>该网址指向当前导航页本身，请换一个网址。</p>
  }

  return (
    <Workbench
      key={hydrated ? 'browser' : 'server'}
      hydrated={hydrated}
      initialDirectory={initialDirectory}
    />
  )
}

function Workbench({ hydrated, initialDirectory }: Props & { hydrated: boolean }) {
  const [state, setState] = useState(() =>
    hydrated
      ? readWorkspace(initialDirectory)
      : { ...initialDirectory, tabs: [] as string[], active: null },
  )
  const [expanded, setFullscreen] = useState(false)
  const writing = useRef(false)
  const [saveError, setSaveError] = useState('')
  const [quick, setQuick] = useState(false)
  const [editor, showEditor] = useState<Site | 'new' | null>(null)
  function setEditor(site: Site | 'new' | null) {
    setSaveError('')
    showEditor(site)
  }
  const [directoryVersion, setDirectoryVersion] = useState(0)
  const [feedback, setFeedback] = useState<{ message: string } | null>(null)
  const clearFeedback = useCallback(() => setFeedback(null), [])
  const [revisions, setRevisions] = useState<Record<string, number>>({})
  const { sites, tabs, active } = state
  const { theme, preference, setPreference } = useThemePreference(hydrated)
  const fullscreen = expanded && !!active
  if (expanded && !active) setFullscreen(false)
  const sharedSites = sites.filter((site) => !site.temporary)
  const byId = new Map(sites.map((site) => [site.id, site]))
  const opened = tabs.map((id) => byId.get(id)!)
  const current = active ? byId.get(active) : undefined

  useEffect(() => {
    if (hydrated) saveWorkspace(state)
  }, [hydrated, state])
  useEffect(() => {
    if (!hydrated || editor) return
    const controller = new AbortController()
    async function sync() {
      if (document.hidden || writing.current) return
      try {
        const response = await fetch('/api/directory', {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!response.ok) return
        const directory = await response.json()
        if (controller.signal.aborted || !isDirectory(directory)) return
        setState((prev) =>
          directory.revision > prev.revision ? applyDirectory(prev, directory) : prev,
        )
      } catch {
        // Retry on focus or the next interval with the last confirmed directory visible.
      }
    }
    const timer = window.setInterval(sync, 10000)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [hydrated, editor])

  async function commit(change: Change) {
    if (writing.current) return false
    writing.current = true
    setSaveError('')
    try {
      const response = await fetch('/api/directory', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: state.revision, ...change }),
        signal: AbortSignal.timeout(10000),
      })
      const directory = await response.json()
      if (!isDirectory(directory) || (!response.ok && response.status !== 409)) throw new Error()
      setState((prev) => {
        if (directory.revision < prev.revision) return prev
        if (response.ok && 'restore' in change) return { ...directory, tabs: [], active: null }
        return applyDirectory(prev, directory)
      })
      if (response.status === 409) {
        const message = '其他人已更新导航，请核对最新内容后再修改。'
        if (editor) setSaveError(message)
        else setFeedback({ message })
        return false
      }
      return true
    } catch {
      const message = '保存失败，请检查网络后重试。'
      if (editor) setSaveError(message)
      else setFeedback({ message })
      return false
    } finally {
      writing.current = false
    }
  }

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

  async function saveSite(site: Site, customFeedback?: string) {
    const existing = byId.get(site.id)
    const isNew = !existing || !!existing.temporary
    const updated = isNew
      ? [...sharedSites, site]
      : sharedSites.map((item) => (item.id === site.id ? site : item))
    if (!(await commit({ sites: updated }))) return false
    setFeedback({
      message:
        customFeedback ??
        (isNew
          ? `已添加「${site.name}」到「${siteGroups(site).join('、')}」`
          : `已保存「${site.name}」`),
    })
    return true
  }

  async function addSites(items: Site[]) {
    if (!items.length) return
    const existing = new Set(
      sharedSites.map((site) => new URL(site.url, location.origin).href.replace(/\/$/, '')),
    )
    const fresh = items.filter((item) => {
      const href = new URL(item.url, location.origin).href.replace(/\/$/, '')
      if (existing.has(href)) return false
      existing.add(href)
      return true
    })
    if (!fresh.length) return
    if (!(await commit({ sites: [...sharedSites, ...fresh] }))) return
    setFeedback({
      message:
        fresh.length === 1
          ? `已添加「${fresh[0]!.name}」到「${fresh[0]!.group}」`
          : `已添加 ${fresh.length} 个网站`,
    })
  }

  function removeSite(id: string) {
    return commit({ sites: sharedSites.filter((site) => site.id !== id) })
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
          restore={async () => {
            if (!(await commit({ restore: true }))) return
            clearFeedback()
            setDirectoryVersion((version) => version + 1)
          }}
          dark={theme === 'dark'}
          toggleTheme={() => setPreference(theme === 'light' ? 'dark' : 'light')}
          followsSystem={preference === 'system'}
          followSystem={() => setPreference('system')}
        />
        <main>
          <Directory
            key={directoryVersion}
            sites={sharedSites}
            saveError={saveError}
            stale={!!editor && editor !== 'new' && editor !== byId.get(editor.id)}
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

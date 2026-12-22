import { useEffect, useState } from 'react'
import { Cross2Icon, ExternalLinkIcon, ReloadIcon } from '@radix-ui/react-icons'
import { openWindow, type Site } from '@/config/sites'

type Props = {
  site: Site
  active: boolean
  refresh: () => void
  makeExternal: () => void
  shortcut: (event: KeyboardEvent) => void
}

export function SiteFrame({ site, active, refresh, shortcut, makeExternal }: Props) {
  const [loaded, setLoaded] = useState(false)
  const [slow, setSlow] = useState(false)
  const noticeKey = 'web-home:notice:' + site.id
  const crossOrigin = new URL(site.url, window.location.origin).origin !== window.location.origin
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(noticeKey) === site.url
    } catch {
      return false
    }
  })
  function dismiss() {
    setDismissed(true)
    try {
      sessionStorage.setItem(noticeKey, site.url)
    } catch {
      // Storage may be disabled. The current frame still remembers the dismissal.
    }
  }
  useEffect(() => {
    if (loaded) return
    const timer = window.setTimeout(() => setSlow(true), 6000)
    return () => window.clearTimeout(timer)
  }, [loaded])
  // Browsers can fire load even when a cross-origin frame is blocked.
  const notice = !dismissed && (crossOrigin || (!loaded && slow) || site.mode === 'external')
  return (
    <section
      role="tabpanel"
      id={'panel-' + site.id}
      aria-label={site.name}
      hidden={!active}
      className="frame"
    >
      {!loaded && <div role="progressbar" aria-label="加载中" className="loading" />}
      {notice && (
        <div className="notice" role="status">
          <span>该页面无法直接显示，可在新窗口打开</span>
          <button className="action" onClick={() => openWindow(site)}>
            <ExternalLinkIcon />
            新窗口打开
          </button>
          <button className="action" onClick={refresh}>
            <ReloadIcon />
            重试
          </button>
          {!site.temporary && (
            <button className="action" onClick={makeExternal}>
              设为新窗口打开
            </button>
          )}
          <button className="icon" aria-label="关闭提示" onClick={dismiss}>
            <Cross2Icon />
          </button>
        </div>
      )}
      <iframe
        data-workbench-site=""
        title={site.name}
        src={site.url}
        onLoad={(event) => {
          setLoaded(true)
          event.currentTarget.contentDocument?.addEventListener('keydown', shortcut)
        }}
      />
    </section>
  )
}

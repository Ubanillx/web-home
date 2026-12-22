import { useEffect, useRef, useState } from 'react'
import { canEmbed, type Site } from '@/config/sites'
import { SiteBadge } from './SiteBadge'
import { useHydrated } from './useHydrated'

export function SitePreview({ site }: { site: Site }) {
  return canEmbed(site) ? (
    <LivePreview site={site} />
  ) : (
    <div className="preview external" aria-hidden="true">
      <SiteBadge site={site} />
      <strong className="truncate">{site.name}</strong>
      <span>新窗口打开</span>
    </div>
  )
}

function LivePreview({ site }: { site: Site }) {
  const pane = useRef<HTMLDivElement>(null)
  const hydrated = useHydrated()
  const [visible, setVisible] = useState(false)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    const node = pane.current!
    const resize = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (width) node.style.setProperty('--scale', String(width / 1280))
    })
    resize.observe(node)
    const observer =
      window.IntersectionObserver &&
      new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setVisible(true)
            observer.disconnect()
          }
        },
        { rootMargin: '120px' },
      )
    observer?.observe(node)
    return () => {
      resize.disconnect()
      observer?.disconnect()
    }
  }, [])
  return (
    <div className="preview" ref={pane} data-loaded={loaded} inert>
      {hydrated && (visible || !window.IntersectionObserver) && (
        <iframe
          data-workbench-site=""
          title={site.name + '预览'}
          aria-hidden="true"
          tabIndex={-1}
          width="1280"
          height="800"
          src={site.url}
          onLoad={() => setLoaded(true)}
        />
      )}
    </div>
  )
}

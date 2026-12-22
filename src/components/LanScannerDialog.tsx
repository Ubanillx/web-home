import { useEffect, useRef, useState } from 'react'
import { Dialog } from '@radix-ui/themes'
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  Cross2Icon,
  ExternalLinkIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  StopIcon,
} from '@radix-ui/react-icons'
import { createId, type Site } from '@/config/sites'
import { SiteBadge } from './SiteBadge'

export type DiscoveredSite = {
  url: string
  host: string
  title: string
  favicon?: string
  embeddable: boolean
  group: string
}

type SubnetInfo = {
  subnet: string
  address: string
  name: string
}

type Props = {
  sites: Site[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAddSites: (items: Site[]) => void
  onOpenUrl: (site: DiscoveredSite) => void
}

function canonicalHref(url: string) {
  try {
    return new URL(url, location.origin).href.replace(/\/$/, '')
  } catch {
    return url.trim().replace(/\/$/, '')
  }
}

export function LanScannerDialog({ sites, open, onOpenChange, onAddSites, onOpenUrl }: Props) {
  const [subnets, setSubnets] = useState<SubnetInfo[]>([])
  const [subnet, setSubnet] = useState('')
  const [ports, setPorts] = useState('')
  const [showOptions, setShowOptions] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState({ scanned: 0, total: 0, found: 0 })
  const [discovered, setDiscovered] = useState<DiscoveredSite[]>([])
  const sourceRef = useRef<EventSource | null>(null)
  const startButtonRef = useRef<HTMLButtonElement>(null)

  const existingUrls = new Set(sites.map((item) => canonicalHref(item.url)))
  const pendingSites = discovered.filter((item) => !existingUrls.has(canonicalHref(item.url)))

  function stopScan() {
    sourceRef.current?.close()
    sourceRef.current = null
    setScanning(false)
  }

  useEffect(() => {
    if (!open) {
      sourceRef.current?.close()
      sourceRef.current = null
      return
    }
    const controller = new AbortController()
    fetch('/api/lan/info', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) {
          throw new Error('unavailable')
        }
        return (await res.json()) as { subnets: SubnetInfo[]; defaultPorts: number[] }
      })
      .then((data) => {
        if (controller.signal.aborted) return
        setUnavailable(false)
        setSubnets(data.subnets)
        setSubnet((prev) => prev || data.subnets[0]?.subnet || '192.168.1.0/24')
        setPorts((prev) => prev || data.defaultPorts.join(', '))
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setUnavailable(true)
      })
    return () => controller.abort()
  }, [open])

  function startScan() {
    stopScan()
    setError('')
    setDiscovered([])
    setProgress({ scanned: 0, total: 0, found: 0 })
    const query = new URLSearchParams()
    if (subnet.trim()) query.set('subnet', subnet.trim())
    if (ports.trim()) query.set('ports', ports.trim())
    const source = new EventSource(`/api/lan/scan?${query.toString()}`)
    sourceRef.current = source
    setScanning(true)

    source.addEventListener('progress', (event) => {
      try {
        setProgress(JSON.parse((event as MessageEvent).data))
      } catch {
        // Ignore malformed progress event
      }
    })
    source.addEventListener('service', (event) => {
      try {
        const item = JSON.parse((event as MessageEvent).data) as DiscoveredSite
        setDiscovered((prev) =>
          prev.some((existing) => canonicalHref(existing.url) === canonicalHref(item.url))
            ? prev
            : [...prev, item],
        )
      } catch {
        // Ignore malformed service event
      }
    })
    source.addEventListener('done', (event) => {
      try {
        setProgress(JSON.parse((event as MessageEvent).data))
      } catch {
        // Ignore malformed done event
      }
      source.close()
      sourceRef.current = null
      setScanning(false)
    })
    source.onerror = () => {
      source.close()
      sourceRef.current = null
      setScanning(false)
      setError('扫描中断，请检查网段格式（如 192.168.0.0/22）后重试')
    }
  }

  function toSite(item: DiscoveredSite): Site {
    const group = item.group || '运维'
    return {
      id: createId(),
      name: item.title || item.host,
      url: item.url,
      host: item.host,
      group,
      groups: [group],
      favicon: item.favicon,
      embeddable: item.embeddable,
      mode: item.embeddable ? 'iframe' : 'external',
    }
  }

  function addOne(item: DiscoveredSite) {
    onAddSites([toSite(item)])
  }

  function addAll() {
    if (!pendingSites.length) return
    onAddSites(pendingSites.map(toSite))
  }

  const percent =
    progress.total > 0 ? Math.min(100, Math.round((progress.scanned / progress.total) * 100)) : 0

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) stopScan()
        onOpenChange(next)
      }}
    >
      <Dialog.Content
        className="sheet lan-dialog"
        maxWidth="560px"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          startButtonRef.current?.focus()
        }}
      >
        <div className="sheet-heading">
          <Dialog.Title mb="0">局域网扫描</Dialog.Title>
          <Dialog.Close>
            <button className="icon" aria-label="关闭弹窗">
              <Cross2Icon />
            </button>
          </Dialog.Close>
        </div>

        <div className="sheet-body lan-body">
          {unavailable ? (
            <div className="lan-empty">
              <p>当前环境不支持局域网扫描，请先启动本地扫描服务。</p>
            </div>
          ) : (
            <>
              <p className="lan-hint">自动扫描局域网里的网站，获取标题和图标</p>

              <button
                type="button"
                className="lan-options-toggle"
                aria-expanded={showOptions}
                onClick={() => setShowOptions((prev) => !prev)}
              >
                <span>扫描范围</span>
                {subnet && !showOptions && <code className="lan-subnet-pill">{subnet}</code>}
                {showOptions ? <ChevronUpIcon /> : <ChevronDownIcon />}
              </button>

              {showOptions && (
                <div className="lan-options">
                  <label>
                    扫描网段
                    <input
                      aria-label="扫描网段"
                      placeholder="例如：192.168.0.0/22"
                      value={subnet}
                      onChange={(event) => setSubnet(event.target.value)}
                    />
                  </label>
                  <p className="lan-range-note">
                    支持网段（如 192.168.0.0/22）、IP 范围，多个用逗号隔开
                  </p>
                  {subnets.length > 1 && (
                    <div className="pills group-choices" role="group" aria-label="本机网段">
                      {subnets.map((item) => (
                        <button
                          key={item.subnet}
                          type="button"
                          aria-pressed={subnet === item.subnet}
                          onClick={() => setSubnet(item.subnet)}
                        >
                          {item.subnet}
                        </button>
                      ))}
                    </div>
                  )}
                  <label>
                    端口
                    <textarea
                      aria-label="扫描端口"
                      rows={2}
                      placeholder="80, 443, 3000, 8080..."
                      value={ports}
                      onChange={(event) => setPorts(event.target.value)}
                    />
                  </label>
                </div>
              )}

              {(scanning || progress.total > 0) && (
                <div className="lan-progress" role="status">
                  <div className="lan-progress-meta">
                    <span>
                      {scanning
                        ? `扫描中… 已找到 ${discovered.length} 个`
                        : `扫描完成，找到 ${discovered.length} 个`}
                    </span>
                    <span className="count">{percent}%</span>
                  </div>
                  <div
                    className="lan-progress-track"
                    role="progressbar"
                    aria-label="扫描进度"
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className="lan-progress-fill" style={{ width: `${percent}%` }} />
                  </div>
                </div>
              )}

              {error && (
                <span role="alert" className="lan-error">
                  {error}
                </span>
              )}

              {discovered.length > 0 ? (
                <ul className="lan-results" aria-label="发现的网站">
                  {discovered.map((item) => {
                    const added = existingUrls.has(canonicalHref(item.url))
                    return (
                      <li key={item.url} className="lan-result-item">
                        <SiteBadge site={{ url: item.url, favicon: item.favicon }} />
                        <div className="lan-result-text">
                          <strong className="truncate">{item.title}</strong>
                          <span className="lan-result-meta">
                            <span>{item.group || '运维'}</span>
                            <code className="truncate">{item.host}</code>
                          </span>
                        </div>
                        <div className="lan-result-actions">
                          <button
                            type="button"
                            className="icon"
                            aria-label={`打开 ${item.title}`}
                            title="打开"
                            onClick={() => {
                              onOpenUrl(item)
                              onOpenChange(false)
                            }}
                          >
                            <ExternalLinkIcon />
                          </button>
                          {added ? (
                            <span className="lan-added">
                              <CheckIcon />
                              已添加
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="action secondary lan-add-btn"
                              onClick={() => addOne(item)}
                            >
                              <PlusIcon />
                              添加
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                !scanning &&
                progress.total > 0 && (
                  <div className="lan-empty">
                    <p>未扫到可用网站，可调整网段或端口后重试。</p>
                  </div>
                )
              )}
            </>
          )}
        </div>

        <footer>
          <Dialog.Close>
            <button type="button" className="action secondary">
              关闭
            </button>
          </Dialog.Close>
          {!unavailable &&
            (scanning ? (
              <button
                ref={startButtonRef}
                type="button"
                className="action primary"
                onClick={stopScan}
              >
                <StopIcon />
                停止扫描
              </button>
            ) : pendingSites.length > 0 ? (
              <>
                <button type="button" className="action secondary" onClick={startScan}>
                  重新扫描
                </button>
                <button type="button" className="action primary" onClick={addAll}>
                  <PlusIcon />
                  全部添加（{pendingSites.length}）
                </button>
              </>
            ) : (
              <button
                ref={startButtonRef}
                type="button"
                className="action primary"
                onClick={startScan}
              >
                <MagnifyingGlassIcon />
                {progress.total > 0 ? '重新扫描' : '开始扫描'}
              </button>
            ))}
        </footer>
      </Dialog.Content>
    </Dialog.Root>
  )
}

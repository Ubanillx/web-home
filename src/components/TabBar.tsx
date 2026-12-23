import { useRef, useLayoutEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { DropdownMenu, AlertDialog } from '@radix-ui/themes'
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  Cross2Icon,
  ResetIcon,
  DotsHorizontalIcon,
  EnterFullScreenIcon,
  ExitFullScreenIcon,
  ExternalLinkIcon,
  HomeIcon,
  LayersIcon,
  GearIcon,
  Pencil1Icon,
  MagnifyingGlassIcon,
  MoonIcon,
  ReloadIcon,
  SunIcon,
} from '@radix-ui/react-icons'
import { openWindow, type Site } from '@/config/sites'
import { ConfigDialog } from './ConfigDialog'
import { SiteBadge } from './SiteBadge'
import { useScrollEdges } from './useScrollEdges'
import { useHydrated } from './useHydrated'

type Navigation = {
  opened: Site[]
  current?: Site
  select: (id: string | null) => void
  refresh: () => void
}

type BarProps = Navigation & {
  close: (id: string) => void
  restore: () => void
  closeOthers: () => void
  closeAll: () => void
  fullscreen: boolean
  expand: () => void
  quick: () => void
  edit: (site: Site) => void
  dark: boolean
  toggleTheme: () => void
  followsSystem: boolean
  followSystem: () => void
}

function SwitchMenu({
  opened,
  current,
  select,
  children,
}: Pick<Navigation, 'opened' | 'current' | 'select'> & { children?: ReactNode }) {
  const label = children ? '已开标签' : '切换标签'
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button className="icon tab-count" title={label} aria-label={label}>
          <LayersIcon />
          <span className="count">{opened.length}</span>
          {children && <ChevronDownIcon />}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="switch-menu">
        <DropdownMenu.Item onSelect={() => select(null)}>
          <HomeIcon />
          首页
        </DropdownMenu.Item>
        {opened.map((site) => (
          <DropdownMenu.Item key={site.id} onSelect={() => select(site.id)}>
            <SiteBadge site={site} />
            <span className="truncate">{site.name}</span>
            {site === current && <CheckIcon />}
          </DropdownMenu.Item>
        ))}
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  )
}

function TabList({
  opened,
  current,
  select,
  close,
}: Pick<BarProps, 'opened' | 'current' | 'select' | 'close'>) {
  const { ref: strip, left, right } = useScrollEdges(opened)
  useLayoutEffect(() => {
    strip.current
      ?.querySelector('[aria-selected="true"]')
      ?.parentElement?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [current, opened.length, strip])

  function move(direction: number) {
    const list = strip.current!
    list.scrollBy({ left: direction * Math.max(100, list.clientWidth * 0.8) })
  }

  function onKeyDown(event: KeyboardEvent) {
    const tab = event.target
    if (!(tab instanceof HTMLButtonElement) || tab.getAttribute('role') !== 'tab') return
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    )
    const index = buttons.indexOf(tab)
    const count = buttons.length
    const destinations: Record<string, number> = {
      ArrowLeft: (index + count - 1) % count,
      ArrowRight: (index + 1) % count,
      Home: 0,
      End: count - 1,
    }
    if (event.key === 'Delete' && current && index > 0) {
      const neighbor = buttons[index + 1] ?? buttons[index - 1]
      close(current.id)
      neighbor?.focus()
      return
    }
    const nextIndex = destinations[event.key]
    if (nextIndex === undefined) return
    const next = buttons[nextIndex]!
    event.preventDefault()
    next.click()
    next.focus()
  }

  return (
    <div className="tab-list" role="tablist" aria-label="已打开的标签" onKeyDown={onKeyDown}>
      <button
        role="tab"
        aria-selected={!current}
        tabIndex={current ? -1 : 0}
        aria-controls="home"
        aria-label="首页"
        className="home-tab"
        title="首页"
        onClick={() => select(null)}
      >
        <img
          className="brand-home-icon"
          src="/brand/topmax-icon.ico"
          alt=""
          width={16}
          height={16}
        />
        <span>首页</span>
      </button>
      {left && (
        <button
          className="icon scroller"
          title="向左滚动"
          aria-label="向左滚动标签"
          onClick={() => move(-1)}
        >
          <ChevronLeftIcon />
        </button>
      )}
      <div className="tab-strip" ref={strip} data-fade-left={left} data-fade-right={right}>
        {opened.map((site) => (
          <div
            key={site.id}
            className="site-tab"
            data-active={current === site}
            onMouseDown={(event) => {
              if (event.button === 1) event.preventDefault()
            }}
            onAuxClick={(event) => {
              if (event.button === 1) close(site.id)
            }}
          >
            <button
              role="tab"
              aria-selected={current === site}
              aria-controls={'panel-' + site.id}
              tabIndex={current === site ? 0 : -1}
              title={site.name + ' · ' + site.url}
              onClick={() => select(site.id)}
            >
              <SiteBadge site={site} />
              <span className="truncate">{site.name}</span>
            </button>
            <button
              className="icon close-tab"
              aria-label={'关闭 ' + site.name}
              title="关闭标签"
              onClick={() => close(site.id)}
            >
              <Cross2Icon />
            </button>
          </div>
        ))}
      </div>
      {right && (
        <button
          className="icon scroller"
          title="向右滚动"
          aria-label="向右滚动标签"
          onClick={() => move(1)}
        >
          <ChevronRightIcon />
        </button>
      )}
    </div>
  )
}

function Refresh({ refresh }: Pick<Navigation, 'refresh'>) {
  return (
    <button className="icon" title="刷新" aria-label="刷新" onClick={refresh}>
      <ReloadIcon />
    </button>
  )
}

export function TabBar(props: BarProps) {
  const { current, opened, dark, fullscreen } = props
  const isMac =
    useHydrated() && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
  const more = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  return (
    <header className="tabbar" data-site={!!current} inert={fullscreen} aria-hidden={fullscreen}>
      <TabList {...props} />
      {opened.length > 0 && (
        <SwitchMenu {...props}>
          <DropdownMenu.Separator />
          {current && (
            <DropdownMenu.Item onSelect={() => props.edit(current)}>
              <Pencil1Icon />
              {current.temporary ? '添加到首页' : '编辑网站'}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item
            disabled={!current || opened.length === 1}
            onSelect={props.closeOthers}
          >
            关闭其他
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={props.closeAll}>关闭全部标签</DropdownMenu.Item>
        </SwitchMenu>
      )}
      {current && (
        <div className="tools site-tools">
          <Refresh refresh={props.refresh} />
          <button
            className="action expand"
            aria-label="网页全屏"
            title="网页全屏"
            onClick={props.expand}
          >
            <EnterFullScreenIcon />
            <span>网页全屏</span>
          </button>
        </div>
      )}
      <div className="tools global-tools">
        <button
          className="action quick"
          aria-label="快速切换"
          aria-keyshortcuts="Control+k Meta+k"
          title={isMac ? '快速切换 (⌘K)' : '快速切换 (Ctrl+K)'}
          onClick={props.quick}
        >
          <MagnifyingGlassIcon />
          <span>快速切换</span>
          <kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <button
          role="switch"
          aria-checked={dark}
          className="icon"
          aria-label="深色模式"
          title={dark ? '浅色模式' : '深色模式'}
          onClick={props.toggleTheme}
        >
          {dark ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <button ref={more} className="icon" aria-label="更多" title="更多">
            <DotsHorizontalIcon />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          {current && (
            <>
              <DropdownMenu.Item onSelect={props.refresh}>
                <ReloadIcon />
                刷新
              </DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => openWindow(current)}>
                <ExternalLinkIcon />
                新窗口打开
              </DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => props.edit(current)}>
                <Pencil1Icon />
                {current.temporary ? '添加到首页' : '编辑网站'}
              </DropdownMenu.Item>
              <DropdownMenu.Separator />
            </>
          )}
          <DropdownMenu.Item onSelect={props.quick}>
            <MagnifyingGlassIcon />
            快速切换
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={props.toggleTheme}>
            {dark ? <SunIcon /> : <MoonIcon />}
            {dark ? '浅色模式' : '深色模式'}
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={props.followSystem}>
            {props.followsSystem && <CheckIcon />}
            跟随系统
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={() => setConfigOpen(true)}>
            <GearIcon />
            环境信息
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => setConfirming(true)}>
            <ResetIcon />
            恢复默认网站
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      <ConfigDialog
        restoreFocus={() => more.current?.focus()}
        open={configOpen}
        onOpenChange={setConfigOpen}
      />
      <AlertDialog.Root open={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Content className="sheet" maxWidth="400px">
          <AlertDialog.Title mb="0">恢复默认网站？</AlertDialog.Title>
          <AlertDialog.Description className="sheet-body" size="2">
            所有人的首页都会恢复为最初的 13 个网站。自定义网站将被移除，当前窗口的标签会全部关闭。
          </AlertDialog.Description>
          <footer>
            <AlertDialog.Cancel>
              <button className="action secondary">取消</button>
            </AlertDialog.Cancel>
            <AlertDialog.Action>
              <button className="action destructive" onClick={props.restore}>
                确认恢复
              </button>
            </AlertDialog.Action>
          </footer>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </header>
  )
}

export function FullscreenControls(props: Navigation & { current: Site; exit: () => void }) {
  const { current, opened, select, refresh, exit } = props
  const [collapsed, setCollapsed] = useState(false)
  function step(delta: number) {
    const index = (opened.indexOf(current) + delta + opened.length) % opened.length
    select(opened[index]!.id)
  }
  return (
    <div className="capsule" data-collapsed={collapsed} role="group" aria-label="网页全屏控制">
      <div className="capsule-tools" hidden={collapsed}>
        <SiteBadge site={current} />
        <span className="capsule-name truncate" title={current.name}>
          {current.name}
        </span>
        <button
          className="icon capsule-step"
          title="上一个标签"
          aria-label="上一个标签"
          disabled={opened.length < 2}
          onClick={() => step(-1)}
        >
          <ChevronLeftIcon />
        </button>
        <button
          className="icon capsule-step"
          title="下一个标签"
          aria-label="下一个标签"
          disabled={opened.length < 2}
          onClick={() => step(1)}
        >
          <ChevronRightIcon />
        </button>
        <SwitchMenu {...props} />
        <span className="divider" aria-hidden="true" />
        <Refresh refresh={refresh} />
        <button className="action exit" aria-label="退出全屏" title="退出全屏 (Esc)" onClick={exit}>
          <ExitFullScreenIcon />
          退出全屏
        </button>
        <span className="divider" aria-hidden="true" />
      </div>
      <button
        className="icon handle"
        title={collapsed ? '展开' : '收起'}
        aria-label={collapsed ? '展开控制栏' : '收起控制栏'}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? <ChevronUpIcon /> : <ChevronDownIcon />}
      </button>
    </div>
  )
}

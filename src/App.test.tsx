import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import App from '@/App'
import * as config from '@/config/env'
import { validUrl } from '@/config/sites'
import { defaultSites } from '@/test/demoSites'
import { GET, PUT } from '@/app/api/directory/route'
import { readDirectory, updateDirectory } from '../server/directory'

beforeEach(() => {
  const folder = mkdtempSync(join(tmpdir(), 'nav-test-'))
  vi.stubEnv('NAV_DATA_DIR', folder)
  onTestFinished(() => {
    vi.unstubAllEnvs()
    rmSync(folder, { recursive: true, force: true })
  })
  updateDirectory({ revision: 0, sites: defaultSites })
  vi.spyOn(window, 'fetch').mockImplementation(async (url, init) => {
    if (url !== '/api/directory') return new Response(null, { status: 404 })
    return init?.method === 'PUT' ? PUT(new Request(location.origin + url, init)) : GET()
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

function setup() {
  const user = userEvent.setup()
  return { user, ...render(<App initialDirectory={readDirectory()} />) }
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const tab = (name: string) => screen.getByRole('tab', { name })
const home = () => tab('首页')
const jenkins = 'Jenkins CI'
const gitlab = 'GitLab 代码库'
const edit = (name: string) => button('编辑 ' + name)

it('默认跟随系统实时切换，手动选择只影响本机并可恢复自动模式', async () => {
  const events = new EventTarget()
  let dark = true
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...media,
    media: query,
    matches: query === '(prefers-color-scheme: dark)' && dark,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  }))
  const { user, container } = setup()
  expect(container.firstElementChild).toHaveClass('dark')
  dark = false
  act(() => {
    events.dispatchEvent(new Event('change'))
  })
  expect(container.firstElementChild).toHaveClass('light')
  await user.click(screen.getByRole('switch'))
  expect(container.firstElementChild).toHaveClass('dark')
  await user.click(button('更多'))
  await user.click(screen.getByRole('menuitem', { name: '跟随系统' }))
  expect(container.firstElementChild).toHaveClass('light')
  expect(readDirectory().revision).toBe(1)
})

it('并发编辑保留先保存的内容，提示旧页面重新核对', async () => {
  const { user } = setup()
  await user.click(edit(jenkins))
  await user.type(screen.getByLabelText('名称'), '旧编辑')
  const latest = { ...defaultSites[0]!, name: '已更新' }
  updateDirectory({ revision: 1, sites: [latest] })
  await user.click(button('保存'))
  expect(await screen.findByRole('alert')).toHaveTextContent('其他人已更新导航')
  expect(button('保存')).toBeDisabled()
  await user.click(button('取消'))
  expect(button('已更新')).toBeVisible()
  expect(readDirectory().sites).toEqual([latest])
})

it('拒绝将临时网址或重复 ID 保存到共享目录', async () => {
  const site = defaultSites[0]!
  for (const sites of [[{ ...site, temporary: true }], [site, site]]) {
    const response = await fetch('/api/directory', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 1, sites }),
    })
    expect(response.status).toBe(400)
  }
  expect(readDirectory().sites).toEqual(defaultSites)
})

it('首屏使用确定的默认值，水合后只恢复已保存的标签', () => {
  const saved = { tabs: ['jenkins'], active: 'jenkins' }
  localStorage.setItem(
    'web-home:v1',
    JSON.stringify({ ...saved, theme: 'dark', sites: [defaultSites[0]] }),
  )
  const getItem = vi.spyOn(Storage.prototype, 'getItem')
  const setItem = vi.spyOn(Storage.prototype, 'setItem')
  const app = (
    <StrictMode>
      <App initialDirectory={readDirectory()} />
    </StrictMode>
  )
  const container = document.createElement('div')
  container.innerHTML = renderToString(app)
  expect(getItem).not.toHaveBeenCalled()
  expect(container.querySelector('.radix-themes')).toHaveClass('light')
  expect(container.querySelectorAll('article')).toHaveLength(8)
  expect(container.querySelector('iframe')).toBeNull()
  document.body.append(container)
  const onRecoverableError = vi.fn()
  const error = vi.spyOn(console, 'error')
  render(app, { container, hydrate: true, onRecoverableError })
  expect(onRecoverableError).not.toHaveBeenCalled()
  expect(error).not.toHaveBeenCalled()
  expect(container.querySelector('.radix-themes')).toHaveClass('light')
  expect(tab(jenkins)).toHaveAttribute('aria-selected', 'true')
  expect(setItem).toHaveBeenCalled()
  for (const [key, value] of setItem.mock.calls) {
    expect(key).toBe('web-home:v2')
    expect(JSON.parse(value)).toEqual({ ...saved, sites: [] })
  }
})

it('首屏展示八个站点，支持多选分类、名称、地址与描述筛选并可清空', async () => {
  const { user } = setup()
  expect(home()).toHaveAttribute('aria-selected', 'true')
  expect(screen.getAllByRole('article')).toHaveLength(8)
  await user.click(button('开发'))
  expect(button('开发')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getAllByRole('article')).toHaveLength(2)
  await user.click(button('业务'))
  expect(button('开发')).toHaveAttribute('aria-pressed', 'true')
  expect(button('业务')).toHaveAttribute('aria-pressed', 'true')
  expect(button('打开 (5)')).toBeVisible()
  expect(screen.getAllByRole('article')).toHaveLength(5)
  await user.click(button('业务'))
  expect(screen.getAllByRole('article')).toHaveLength(2)
  const search = screen.getByLabelText('搜索网站')
  for (const query of ['JENKINS', 'ci.intra', '自动化构建', '/jenkins.html']) {
    fireEvent.change(search, { target: { value: query } })
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(button(jenkins)).toBeVisible()
  }
  await user.click(button('清空搜索'))
  await user.click(button('全部'))
  await user.click(button('外站'))
  expect(screen.getByText('没有找到相关网站')).toBeVisible()
  await user.click(button('清空筛选'))
  expect(screen.getAllByRole('article')).toHaveLength(8)
})

it('切换保留同一 iframe、输入内容和滚动位置，显式刷新只更新当前站点', async () => {
  const { user } = setup()
  await user.click(button(jenkins))
  const frame = screen.getByTitle<HTMLIFrameElement>(jenkins)
  expect(frame).toHaveAttribute('src', '/demo/jenkins.html')
  const doc = frame.contentDocument!
  doc.open()
  doc.write('<body><input value="构建任务"></body>')
  doc.close()
  doc.body.scrollTop = 80
  await user.click(home())
  expect(screen.getByText('已打开')).toBeVisible()
  await user.click(button(gitlab))
  const second = screen.getByTitle(gitlab)
  expect(frame).not.toBeVisible()
  await user.dblClick(tab(jenkins))
  expect(frame).toBeVisible()
  expect(screen.getByTitle(jenkins)).toBe(frame)
  expect(frame.contentDocument?.querySelector('input')?.value).toBe('构建任务')
  expect(frame.contentDocument?.body.scrollTop).toBe(80)
  await user.click(button('刷新'))
  expect(screen.getByTitle(jenkins)).not.toBe(frame)
  expect(screen.getByTitle(gitlab)).toBe(second)
})

it('按分组和全部打开去重，支持关闭按钮、中键、菜单切换与批量关闭', async () => {
  const { user } = setup()
  await user.click(button('开发'))
  await user.click(button('打开 (2)'))
  expect(screen.getAllByRole('tab')).toHaveLength(3)
  await user.click(button('关闭 ' + jenkins))
  expect(tab(gitlab)).toHaveAttribute('aria-selected', 'true')
  await user.pointer({ target: tab(gitlab), keys: '[MouseMiddle]' })
  expect(home()).toHaveAttribute('aria-selected', 'true')
  await user.click(button('全部'))
  await user.click(button('全部打开'))
  expect(screen.getAllByRole('tab')).toHaveLength(9)
  await user.click(home())
  expect(screen.getAllByText('已打开')).toHaveLength(8)
  await user.click(button('开发'))
  await user.click(button('已全部打开'))
  expect(tab(jenkins)).toHaveAttribute('aria-selected', 'true')
  await user.click(home())
  await user.click(button('全部'))
  await user.click(button('已全部打开'))
  expect(document.querySelectorAll('iframe')).toHaveLength(8)
  await user.click(button('已开标签'))
  await user.click(screen.getByRole('menuitem', { name: gitlab }))
  await user.click(button('已开标签'))
  await user.click(screen.getByRole('menuitem', { name: '关闭其他' }))
  expect(screen.getAllByRole('tab')).toHaveLength(2)
  expect(tab(gitlab)).toHaveAttribute('aria-selected', 'true')
  await user.click(button('已开标签'))
  await user.click(screen.getByRole('menuitem', { name: '关闭全部标签' }))
  expect(screen.getAllByRole('tab')).toEqual([home()])
})

it('键盘可循环切换、关闭激活站点并将焦点交给相邻标签', async () => {
  const { user } = setup()
  await user.click(button('开发'))
  await user.click(button('打开 (2)'))
  await user.click(tab(jenkins))
  await user.keyboard('{ArrowRight}')
  expect(tab(gitlab)).toHaveFocus()
  await user.keyboard('{ArrowRight}')
  expect(home()).toHaveFocus()
  await user.keyboard('{End}{Delete}')
  expect(tab(jenkins)).toHaveFocus()
  expect(tab(jenkins)).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Delete}')
  expect(home()).toHaveFocus()
})

it('网页全屏收纳与切站，支持退出按钮、Esc 和菜单返回首页', async () => {
  const { user, container } = setup()
  const requestFullscreen = vi.fn()
  const original = Element.prototype.requestFullscreen
  Element.prototype.requestFullscreen = requestFullscreen
  onTestFinished(() => {
    Element.prototype.requestFullscreen = original
  })
  await user.click(button('开发'))
  await user.click(button('打开 (2)'))
  expect(document.querySelectorAll('iframe')).toHaveLength(2)
  await user.click(button('网页全屏'))
  expect(screen.queryByRole('tablist')).toBeNull()
  expect(container.querySelector('.workbench')).toHaveAttribute('data-fullscreen', 'true')
  await user.click(button('收起控制栏'))
  expect(screen.queryByRole('button', { name: '退出全屏' })).toBeNull()
  await user.click(button('展开控制栏'))
  await user.click(button('下一个标签'))
  expect(screen.getByRole('tabpanel', { name: gitlab })).toBeVisible()
  await user.click(button('上一个标签'))
  expect(screen.getByRole('tabpanel', { name: jenkins })).toBeVisible()
  await user.click(button('退出全屏'))
  await user.click(button('网页全屏'))
  await user.keyboard('{Escape}')
  await user.click(button('网页全屏'))
  await user.click(button('切换标签'))
  await user.click(screen.getByRole('menuitem', { name: '首页' }))
  expect(home()).toHaveAttribute('aria-selected', 'true')
  expect(requestFullscreen).not.toHaveBeenCalled()
})

it('Ctrl+K、Cmd+K 和顶栏入口支持优先切换已开站点和键盘搜索', async () => {
  const { user } = setup()
  await user.keyboard('{Control>}k{/Control}')
  expect(screen.getByRole('combobox')).toHaveFocus()
  expect(screen.getAllByRole('option')[0]).toHaveTextContent('首页')
  await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
  expect(tab(gitlab)).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Meta>}k{/Meta}')
  const [navigation, current] = screen.getAllByRole('option')
  expect(navigation).toHaveAttribute('aria-selected', 'true')
  expect(current).toHaveTextContent(gitlab)
  expect(current).toHaveTextContent('开发')
  expect(current).toHaveTextContent('当前')
  expect(current).toHaveAttribute('aria-current', 'page')
  expect(current).toHaveAttribute('aria-selected', 'false')
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{Enter}')
  expect(screen.getAllByRole('tab')).toHaveLength(2)
  await user.click(button('快速切换'))
  await user.keyboard('jenkins{Enter}')
  expect(tab(jenkins)).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Control>}k{/Control}home{Enter}')
  expect(home()).toHaveAttribute('aria-selected', 'true')
})

it('新增时校验输入，保存后重新挂载读回自定义站点、主题、已开及激活标签，再编辑与确认删除', async () => {
  const { user, unmount, container } = setup()
  await user.click(screen.getByRole('switch'))
  expect(container.firstElementChild).toHaveClass('dark')
  await user.click(button(jenkins))
  await user.click(home())
  await user.click(button('添加网站'))
  expect(screen.getByLabelText('网址')).toHaveFocus()
  await user.click(button('保存'))
  expect(screen.getByText('请填写名称')).toBeVisible()
  await user.type(screen.getByLabelText('名称'), '运营台')
  expect(screen.queryByText('请填写名称')).toBeNull()
  const url = screen.getByLabelText('网址')
  await user.type(url, 'javascript:invalid')
  await user.click(button('保存'))
  expect(url).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByText('请输入正确的网址')).toBeVisible()
  await user.clear(url)
  await user.type(url, 'https://ops.example.org/home')
  expect(url).toHaveAttribute('aria-invalid', 'false')
  expect(screen.queryByText('请输入正确的网址')).toBeNull()
  const dialog = screen.getByRole('dialog', { name: '添加网站' })
  await user.click(within(dialog).getByRole('button', { name: '运维' }))
  expect(within(dialog).getByRole('button', { name: '业务' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(within(dialog).getByRole('button', { name: '运维' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await user.type(screen.getByLabelText('新分类（选填）'), '运营工具')
  await user.click(button('保存'))
  expect(screen.getByText('ops.example.org')).toBeVisible()
  await user.click(button('全部'))
  await user.click(button('运营台'))
  unmount()
  const next = render(<App initialDirectory={readDirectory()} />)
  expect(next.container.firstElementChild).toHaveClass('dark')
  expect(screen.getAllByRole('tab')).toHaveLength(3)
  expect(tab('运营台')).toHaveAttribute('aria-selected', 'true')
  await user.click(home())
  await user.click(edit('运营台'))
  await user.type(screen.getByLabelText('名称'), '新版')
  await user.click(button('保存'))
  expect(tab('运营台新版')).toBeInTheDocument()
  await user.click(edit('运营台新版'))
  await user.click(button('删除网站'))
  await user.click(button('确认删除'))
  expect(screen.queryByText('运营台新版')).toBeNull()
  expect(screen.getAllByRole('tab')).toHaveLength(2)
  await user.click(screen.getByRole('switch'))
  expect(next.container.firstElementChild).toHaveClass('light')
})

it('编辑当前站点时失焦校验，切换为新窗口后关闭旧标签并持久化', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const { user, unmount } = setup()
  await user.click(button(jenkins))
  await user.click(button('已开标签'))
  await user.click(screen.getByRole('menuitem', { name: '编辑网站' }))
  expect(screen.getByLabelText('网址')).toHaveFocus()
  const url = screen.getByLabelText('网址')
  await user.clear(url)
  await user.tab()
  expect(url).toHaveAttribute('aria-invalid', 'true')
  await user.type(url, '/demo/jenkins.html')
  expect(url).toHaveAttribute('aria-invalid', 'false')
  const modes = within(screen.getByRole('radiogroup', { name: '打开方式' }))
  expect(modes.getByRole('radio', { name: /页内打开/ })).toBeChecked()
  await user.click(modes.getByRole('radio', { name: '新窗口打开' }))
  await user.click(button('保存'))
  expect(screen.queryByRole('tab', { name: jenkins })).toBeNull()
  expect(home()).toHaveAttribute('aria-selected', 'true')
  unmount()
  render(<App initialDirectory={readDirectory()} />)
  await user.click(button(jenkins))
  expect(open).toHaveBeenCalledWith('/demo/jenkins.html', '_blank', 'noopener,noreferrer')
  expect(button(jenkins).closest('article')?.querySelector('iframe')).toBeNull()
})

it('跨域加载即使触发 load 也可重试、在新窗口打开或切换为默认外链', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const site = { ...defaultSites[0]!, url: 'https://example.org/ci' }
  updateDirectory({ revision: 1, sites: [site] })
  const { user } = setup()
  await user.click(button(jenkins))
  const frame = screen.getByTitle(jenkins)
  fireEvent.load(frame)
  expect(screen.getByRole('status')).toHaveTextContent('该页面无法直接显示，可在新窗口打开')
  await user.click(button('重试'))
  expect(screen.getByTitle(jenkins)).not.toBe(frame)
  await user.click(button('新窗口打开'))
  expect(open).toHaveBeenCalledWith(site.url, '_blank', 'noopener,noreferrer')
  await user.click(button('设为新窗口打开'))
  expect(screen.getAllByRole('tab')).toEqual([home()])
  expect(open).toHaveBeenCalledTimes(2)
  await user.click(button(jenkins))
  expect(open).toHaveBeenCalledTimes(3)
})

it('关闭跨域提示后，同一会话重新打开该站点会保留关闭状态', async () => {
  const site = { ...defaultSites[0]!, url: 'https://example.org/ci' }
  updateDirectory({ revision: 1, sites: [site] })
  const { user, unmount } = setup()
  await user.click(button(jenkins))
  await user.click(button('关闭提示'))
  await user.click(button('刷新'))
  expect(screen.queryByRole('status')).toBeNull()
  unmount()
  render(<App initialDirectory={readDirectory()} />)
  expect(screen.queryByRole('status')).toBeNull()
})

it('旧数据的外链标签自动清理，批量及本组打开提示跳过数量，管理菜单可恢复默认', async () => {
  const sites = defaultSites.map((site) =>
    site.name === jenkins ? { ...site, mode: 'external' } : site,
  )
  updateDirectory({ revision: 1, sites })
  localStorage.setItem('web-home:v1', JSON.stringify({ tabs: ['jenkins'], active: 'jenkins' }))
  const { user } = setup()
  expect(screen.getAllByRole('tab')).toEqual([home()])
  expect(within(button(jenkins).closest('article')!).getAllByRole('button')).toHaveLength(3)
  await user.click(button('开发'))
  await user.click(button('打开 (2)'))
  expect(screen.getByRole('status')).toHaveTextContent('已打开 1 个，另 1 个需在新窗口打开')
  await user.click(home())
  await user.click(button('全部'))
  await user.click(button('全部打开'))
  expect(screen.getByRole('status')).toHaveTextContent('已打开 7 个，另 1 个需在新窗口打开')
  expect(screen.getAllByRole('tab')).toHaveLength(8)
  await user.click(home())
  await user.click(button('更多'))
  await user.click(screen.getByRole('menuitem', { name: '恢复默认网站' }))
  await user.click(button('确认恢复'))
  expect(screen.getAllByRole('tab')).toHaveLength(1)
  expect(screen.getAllByRole('article')).toHaveLength(13)
  await user.click(button('个人工作台'))
  expect(tab('个人工作台')).toBeVisible()
})

it('全部为新窗口模式的分组提供反馈，悬停保留提示，移开后自动消失', () => {
  vi.useFakeTimers()
  updateDirectory({ revision: 1, sites: [{ ...defaultSites[0], mode: 'external' }] })
  render(<App initialDirectory={readDirectory()} />)
  fireEvent.click(button('全部打开'))
  const toast = screen.getByRole('status')
  expect(toast).toHaveTextContent('这些网站仅支持新窗口打开，请逐个点击')
  fireEvent.mouseEnter(toast)
  act(() => vi.advanceTimersByTime(6000))
  expect(toast).toBeVisible()
  fireEvent.mouseLeave(toast)
  act(() => vi.advanceTimersByTime(4500))
  expect(screen.queryByRole('status')).toBeNull()
})

it('六秒超时后重试，加载完成后进度与提示消失', () => {
  vi.useFakeTimers()
  render(<App initialDirectory={readDirectory()} />)
  fireEvent.click(button(jenkins))
  expect(screen.getByRole('progressbar')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(5999))
  expect(screen.queryByRole('status')).toBeNull()
  act(() => vi.advanceTimersByTime(1))
  expect(screen.getByRole('status')).toBeInTheDocument()
  fireEvent.click(button('重试'))
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.load(screen.getByTitle(jenkins))
  expect(screen.queryByRole('progressbar')).toBeNull()
})

it.each([
  '//other.org',
  '/\\evil.org',
  'data:text/html,a',
  'https://',
  'https:///foo',
  'ftp://server',
  'http://user@example.com',
  'bad url',
  '',
])('拒绝非法地址 %s', (url) => {
  expect(validUrl(url)).toBe(false)
})

it.each([
  '{',
  JSON.stringify({ sites: [{}] }),
  JSON.stringify({ sites: [defaultSites[0], defaultSites[0]] }),
])('损坏存储回退到默认站点 %s', (raw) => {
  localStorage.setItem('web-home:v1', raw)
  setup()
  expect(screen.getAllByRole('article')).toHaveLength(8)
})

it('浏览器禁止存储时仍可打开站点', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('unavailable')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('unavailable')
  })
  const { user } = setup()
  await user.click(button(jenkins))
  expect(tab(jenkins)).toBeVisible()
})

it.each([
  ['development', '开发环境'],
  ['test', '测试环境'],
])('在 %s 显示配置并恢复触发按钮焦点', async (mode, label) => {
  vi.spyOn(config, 'env', 'get').mockReturnValue(config.parseEnv({ MODE: mode }))
  const { user } = setup()
  const trigger = button('更多')
  await user.click(trigger)
  await user.click(screen.getByRole('menuitem', { name: '环境信息' }))
  const dialog = screen.getByRole('dialog', { name: '环境信息' })
  expect(dialog).toHaveTextContent(label)
  expect(dialog).toHaveTextContent('"appEnv": "' + mode + '"')
  await user.keyboard('{Escape}')
  expect(trigger).toHaveFocus()
})

it('生产模式默认隐藏环境徽标', () => {
  vi.spyOn(config, 'env', 'get').mockReturnValue(config.parseEnv({ MODE: 'production' }))
  setup()
  expect(screen.queryByRole('button', { name: /查看配置/ })).toBeNull()
})

it('默认浅色，预览不可交互，图标失败回退，明确禁止嵌入的网站直接外开', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const sites = defaultSites.map((site) =>
    site.id === 'gitlab' ? { ...site, embeddable: false } : site,
  )
  updateDirectory({ revision: 1, sites })
  localStorage.setItem('web-home:v1', JSON.stringify({ tabs: ['gitlab'] }))
  const { user, container } = setup()
  expect(container.firstElementChild).toHaveClass('light')
  expect(container.querySelectorAll('.preview iframe')).toHaveLength(7)
  const preview = screen.getByTitle(jenkins + '预览')
  expect(preview).toHaveAttribute('width', '1280')
  expect(preview).toHaveAttribute('height', '800')
  expect(preview).toHaveAttribute('aria-hidden', 'true')
  expect(preview).toHaveAttribute('tabindex', '-1')
  fireEvent.error(button(jenkins).querySelector('img')!)
  expect(button(jenkins).querySelector('svg')).toBeTruthy()
  await user.click(button(gitlab))
  expect(open).toHaveBeenCalledWith('/demo/gitlab.html', '_blank', 'noopener,noreferrer')
  expect(screen.getAllByRole('tab')).toEqual([home()])
})

it('直达网址复用临时标签，关闭后不留在首页', async () => {
  const { user } = setup()
  const host = '192.168.1.20:8080'
  const field = screen.getByLabelText('搜索网站')
  for (const address of [host, 'http://' + host + '/']) {
    await user.type(field, address + '{Enter}')
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    expect(screen.getByTitle(host)).toHaveAttribute('src', 'http://' + host)
    await user.click(home())
    expect(screen.getAllByRole('article')).toHaveLength(8)
  }
  await user.click(button('关闭 ' + host))
  expect(JSON.parse(localStorage.getItem('web-home:v2')!).sites).toEqual([])
  expect(readDirectory().revision).toBe(1)
})

it('同源网址自动填入网页标题及声明的图标', async () => {
  const response = new Response('<title>仓库概览</title><link rel="icon" href="icons/brand.svg">', {
    headers: { 'Content-Type': 'text/html' },
  })
  Object.defineProperty(response, 'url', { value: location.origin + '/docs/project' })
  vi.mocked(window.fetch).mockResolvedValueOnce(response)
  const { user } = setup()
  await user.click(button('添加网站'))
  await user.type(screen.getByLabelText('网址'), '/docs/project')
  expect(await screen.findByDisplayValue('仓库概览')).toBeVisible()
  await user.click(button('保存'))
  expect(button('仓库概览').querySelector('img')).toHaveAttribute(
    'src',
    location.origin + '/docs/icons/brand.svg',
  )
})

it('局域网扫描弹窗支持发现网站并一键添加至首页', async () => {
  const listeners = new Map<string, (event: MessageEvent) => void>()
  class MockEventSource {
    url: string
    onerror: (() => void) | null = null
    constructor(url: string) {
      this.url = url
      queueMicrotask(() => {
        listeners.get('progress')?.({
          data: JSON.stringify({ scanned: 1, total: 1, found: 1 }),
        } as MessageEvent)
        listeners.get('service')?.({
          data: JSON.stringify({
            url: 'http://192.168.1.60:9443/',
            host: '192.168.1.60:9443',
            title: 'Portainer 容器管理',
            favicon: '/__lan/favicon?url=http%3A%2F%2F192.168.1.60%3A9443%2Ffavicon.ico',
            embeddable: true,
            group: '运维',
          }),
        } as MessageEvent)
        listeners.get('done')?.({
          data: JSON.stringify({ scanned: 1, total: 1, found: 1 }),
        } as MessageEvent)
      })
    }
    addEventListener(type: string, handler: (event: MessageEvent) => void) {
      listeners.set(type, handler)
    }
    close() {}
  }
  const origES = globalThis.EventSource
  globalThis.EventSource = MockEventSource as unknown as typeof EventSource
  onTestFinished(() => {
    globalThis.EventSource = origES
  })
  vi.mocked(window.fetch).mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        subnets: [{ subnet: '192.168.1.0/24', address: '192.168.1.10', name: 'eth0' }],
        defaultPorts: [80, 8080, 9443],
      }),
      { headers: { 'Content-Type': 'application/json' } },
    ),
  )

  const { user } = setup()
  await user.click(button('扫描局域网'))
  expect(await screen.findByRole('dialog', { name: '局域网扫描' })).toBeVisible()
  await user.click(button('开始扫描'))
  expect(await screen.findByText('Portainer 容器管理')).toBeVisible()
  await user.click(button(/全部添加/))
  expect(screen.getByText('已添加')).toBeVisible()
  await user.click(button('关闭'))
  expect(button('Portainer 容器管理')).toBeVisible()
})

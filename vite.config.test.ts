// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import viteConfig from './vite.config.ts'

afterEach(() => vi.unstubAllEnvs())

it.each([
  ['', '/api'],
  ['/v2', '/v2'],
  [' /v2/// ', '/v2'],
  ['/', undefined],
  ['//api.example.com', undefined],
  ['http://api.example.com', undefined],
  ['https://api.example.com', undefined],
])('按 API 地址「%s」推导代理前缀', async (baseUrl, prefix) => {
  const target = 'http://localhost:9090'
  vi.stubEnv('VITE_API_BASE_URL', baseUrl)
  vi.stubEnv('VITE_API_PROXY_TARGET', target)
  const config = await viteConfig({ command: 'serve', mode: 'development' })
  expect(config.server?.proxy).toEqual(
    prefix ? { [prefix]: { target, changeOrigin: true } } : undefined,
  )
})

it('代理目标为空时关闭相对路径代理', async () => {
  vi.stubEnv('VITE_API_BASE_URL', '/api')
  vi.stubEnv('VITE_API_PROXY_TARGET', ' ')
  const config = await viteConfig({ command: 'serve', mode: 'development' })
  expect(config.server?.proxy).toBeUndefined()
})

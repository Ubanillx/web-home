// @vitest-environment node
import { expect, it } from 'vitest'
import { GET as healthz } from './healthz/route'
import { GET as health } from './api/health/route'

it('为部署检查返回纯文本 ok', async () => {
  const response = healthz()
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('text/plain')
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.text()).toBe('ok')
})

it('为应用健康检查返回 JSON', async () => {
  const response = health()
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('application/json')
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ status: 'ok' })
})

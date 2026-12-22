// @vitest-environment node
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { GET as getInfo } from './info/route'
import { GET as getMeta } from './meta/route'
import { GET as getFavicon } from './favicon/route'
import { GET as getScan } from './scan/route'

describe('Next.js /api/lan/* Route Handlers', () => {
  let targetServer: http.Server
  let targetPort: number

  beforeAll(async () => {
    targetServer = http.createServer((req, res) => {
      if (req.url === '/icon.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' })
        res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"></svg>')
        return
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end('<head><title>Next 全栈扫描测试站</title><link rel="icon" href="/icon.svg"></head>')
    })
    await new Promise<void>((resolve) => targetServer.listen(0, '127.0.0.1', resolve))
    targetPort = (targetServer.address() as AddressInfo).port
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => targetServer.close(() => resolve()))
  })

  it('返回本机网卡网段与默认端口', async () => {
    const res = getInfo()
    expect(res.status).toBe(200)
    const data = (await res.json()) as { subnets: unknown[]; defaultPorts: number[] }
    expect(data.subnets.length).toBeGreaterThan(0)
    expect(data.defaultPorts).toContain(8080)
  })

  it('抓取本地服务元数据与图标，并拒绝公网地址', async () => {
    const metaRes = await getMeta(
      new Request(
        `http://localhost/api/lan/meta?url=${encodeURIComponent(`http://127.0.0.1:${targetPort}/`)}`,
      ),
    )
    expect(metaRes.status).toBe(200)
    const meta = (await metaRes.json()) as { title: string; favicon?: string }
    expect(meta.title).toBe('Next 全栈扫描测试站')
    expect(meta.favicon).toBeTruthy()

    const publicRes = await getMeta(
      new Request(`http://localhost/api/lan/meta?url=${encodeURIComponent('https://example.com')}`),
    )
    expect(publicRes.status).toBe(403)

    const iconRes = await getFavicon(
      new Request(
        `http://localhost/api/lan/favicon?url=${encodeURIComponent(`http://127.0.0.1:${targetPort}/icon.svg`)}`,
      ),
    )
    expect(iconRes.status).toBe(200)
    expect(iconRes.headers.get('content-type')).toContain('image/svg+xml')

    const missingIcon = await getFavicon(
      new Request(
        `http://localhost/api/lan/favicon?url=${encodeURIComponent('https://example.com/favicon.ico')}`,
      ),
    )
    expect(missingIcon.status).toBe(404)
  })

  it('通过 SSE 流式返回局域网探测结果并拒绝非法网段', async () => {
    const badRes = await getScan(
      new Request('http://localhost/api/lan/scan?subnet=8.8.8.0/24&ports=80'),
    )
    expect(badRes.status).toBe(400)

    const scanRes = await getScan(
      new Request(`http://localhost/api/lan/scan?subnet=127.0.0.1/32&ports=${targetPort}`),
    )
    expect(scanRes.status).toBe(200)
    expect(scanRes.headers.get('content-type')).toContain('text/event-stream')
    expect(scanRes.headers.get('x-accel-buffering')).toBe('no')
    const body = await scanRes.text()
    expect(body).toContain('event: progress')
    expect(body).toContain('event: service')
    expect(body).toContain('Next 全栈扫描测试站')
    expect(body).toContain('event: done')
  })
})

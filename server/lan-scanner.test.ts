// @vitest-environment node
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  extractHtmlMeta,
  fetchSiteMeta,
  handleLanRequest,
  inferGroup,
  isAllowedLanHost,
  isEmbeddable,
  isPrivateIpv4,
  parsePorts,
  parseSubnet,
  probeWebEndpoint,
} from './lan-scanner.mjs'

describe('lan-scanner 单元校验与安全边界', () => {
  it('仅允许私有 IPv4 与局域网域名，拒绝公网地址', () => {
    expect(isPrivateIpv4('192.168.1.10')).toBe(true)
    expect(isPrivateIpv4('10.0.0.5')).toBe(true)
    expect(isPrivateIpv4('172.16.8.1')).toBe(true)
    expect(isPrivateIpv4('127.0.0.1')).toBe(true)
    expect(isPrivateIpv4('8.8.8.8')).toBe(false)
    expect(isPrivateIpv4('172.32.0.1')).toBe(false)

    expect(isAllowedLanHost('localhost')).toBe(true)
    expect(isAllowedLanHost('nas.local')).toBe(true)
    expect(isAllowedLanHost('git.intra')).toBe(true)
    expect(isAllowedLanHost('example.com')).toBe(false)
    expect(isAllowedLanHost('1.1.1.1')).toBe(false)
  })

  it('正确解析私有网段（含 /22 等大网段）、IP 范围及多网段并拒绝非法或过大网段', () => {
    expect(parseSubnet('127.0.0.1/32')).toEqual(['127.0.0.1'])
    expect(parseSubnet('192.168.1.10-12')).toEqual(['192.168.1.10', '192.168.1.11', '192.168.1.12'])
    expect(parseSubnet('192.168.0.254-192.168.1.2')).toEqual([
      '192.168.0.254',
      '192.168.0.255',
      '192.168.1.0',
      '192.168.1.1',
      '192.168.1.2',
    ])
    expect(parseSubnet('192.168.1.0/24')).toHaveLength(254)
    const slash22 = parseSubnet('192.168.0.0/22')
    expect(slash22).toHaveLength(1022)
    expect(slash22[0]).toBe('192.168.0.1')
    expect(slash22[slash22.length - 1]).toBe('192.168.3.254')
    expect(parseSubnet('192.168.1.230/22')).toEqual(slash22)
    expect(parseSubnet('192.168.1.1, 192.168.2.1-2')).toEqual([
      '192.168.1.1',
      '192.168.2.1',
      '192.168.2.2',
    ])
    expect(() => parseSubnet('8.8.8.0/24')).toThrow()
    expect(() => parseSubnet('192.168.0.0/16')).toThrow()
    expect(() => parsePorts('99999')).toThrow()
    expect(parsePorts('80, 443, 80, 8080')).toEqual([80, 443, 8080])
  })

  it('正确提取网页标题、图标、嵌入策略与分组建议', () => {
    const meta = extractHtmlMeta(
      '<html><head><title>Grafana &amp; Metrics</title><link rel="shortcut icon" href="/img/fav.svg"></head></html>',
      'http://192.168.1.30:3000/',
    )
    expect(meta).toEqual({
      title: 'Grafana & Metrics',
      iconUrl: 'http://192.168.1.30:3000/img/fav.svg',
    })
    expect(isEmbeddable({})).toBe(true)
    expect(isEmbeddable({ 'x-frame-options': 'DENY' })).toBe(false)
    expect(isEmbeddable({ 'content-security-policy': "frame-ancestors 'self'" })).toBe(false)
    expect(inferGroup('Jenkins CI', 'http://192.168.1.20:8080')).toBe('开发')
    expect(inferGroup('Grafana Dashboard', 'http://192.168.1.30:3000')).toBe('运维')
    expect(inferGroup('Confluence Wiki', 'http://192.168.1.40:8090')).toBe('业务')
    expect(inferGroup('Portainer', 'http://192.168.1.60:9443')).toBe('运维')
  })
})

describe('lan-scanner 本地 HTTP 服务端到端探测', () => {
  let targetServer: http.Server
  let targetPort: number
  let apiServer: http.Server
  let apiPort: number

  beforeAll(async () => {
    targetServer = http.createServer((req, res) => {
      if (req.url === '/icon.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' })
        res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"></svg>')
        return
      }
      if (req.url === '/blocked') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Frame-Options': 'SAMEORIGIN',
        })
        res.end('<title>受限后台</title>')
        return
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end('<head><title>本地 Jenkins 服务</title><link rel="icon" href="/icon.svg"></head>')
    })
    await new Promise<void>((resolve) => targetServer.listen(0, '127.0.0.1', resolve))
    targetPort = (targetServer.address() as AddressInfo).port

    apiServer = http.createServer((req, res) => {
      handleLanRequest(req, res).then((handled) => {
        if (!handled) {
          res.statusCode = 404
          res.end()
        }
      })
    })
    await new Promise<void>((resolve) => apiServer.listen(0, '127.0.0.1', resolve))
    apiPort = (apiServer.address() as AddressInfo).port
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => targetServer.close(() => resolve()))
    await new Promise<void>((resolve) => apiServer.close(() => resolve()))
  })

  it('探测本地网页服务、提取标题图标与嵌入标志，并拒绝公网元数据请求', async () => {
    const probed = await probeWebEndpoint('127.0.0.1', targetPort)
    expect(probed).toMatchObject({
      title: '本地 Jenkins 服务',
      group: '开发',
      embeddable: true,
    })
    expect(probed?.favicon).toContain('/__lan/favicon?url=')

    const blocked = await fetchSiteMeta(`http://127.0.0.1:${targetPort}/blocked`)
    expect(blocked.title).toBe('受限后台')
    expect(blocked.embeddable).toBe(false)

    const infoRes = await fetch(`http://127.0.0.1:${apiPort}/__lan/info`)
    expect(infoRes.status).toBe(200)
    const info = (await infoRes.json()) as { subnets: unknown[]; defaultPorts: number[] }
    expect(info.subnets.length).toBeGreaterThan(0)
    expect(info.defaultPorts).toContain(8080)

    const blockedPublic = await fetch(
      `http://127.0.0.1:${apiPort}/__lan/meta?url=${encodeURIComponent('https://example.com')}`,
    )
    expect(blockedPublic.status).toBe(403)

    const iconRes = await fetch(`http://127.0.0.1:${apiPort}${probed!.favicon}`)
    expect(iconRes.status).toBe(200)
    expect(iconRes.headers.get('content-type')).toContain('image/svg+xml')

    const scanRes = await fetch(
      `http://127.0.0.1:${apiPort}/__lan/scan?subnet=127.0.0.1/32&ports=${targetPort}`,
    )
    expect(scanRes.status).toBe(200)
    const body = await scanRes.text()
    expect(body).toContain('event: service')
    expect(body).toContain('本地 Jenkins 服务')
    expect(body).toContain('event: done')
  })
})

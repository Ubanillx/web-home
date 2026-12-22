import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import os from 'node:os'
import { pathToFileURL } from 'node:url'

export const DEFAULT_PORTS = [
  80, 443, 3000, 5000, 5173, 8000, 8080, 8081, 8088, 8443, 8888, 9000, 9090, 9443,
]
const HTTPS_PORTS = new Set([443, 8443, 9443])
const MIN_CIDR_PREFIX = 20
const MAX_HOSTS = 4094
const MAX_PORTS = 24
const MAX_HTML_BYTES = 65536
const MAX_FAVICON_BYTES = 262144

export function isPrivateIpv4(ip) {
  const parts = String(ip).split('.')
  if (parts.length !== 4) return false
  const nums = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : -1))
  if (nums.some((n) => n < 0 || n > 255)) return false
  const [a, b] = nums
  if (a === 10 || a === 127) return true
  if (a === 192 && b === 168) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  return false
}

export function isAllowedLanHost(hostname) {
  const host = String(hostname || '')
    .trim()
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
  if (!host) return false
  if (host === 'localhost' || host === '::1') return true
  if (isPrivateIpv4(host)) return true
  if (
    host.endsWith('.local') ||
    host.endsWith('.lan') ||
    host.endsWith('.internal') ||
    host.endsWith('.intra')
  ) {
    return true
  }
  return false
}

const VIRTUAL_IFACE_PATTERN =
  /vethernet|wsl|docker|hyper-v|vmnet|vmware|virtualbox|vbox|virbr|br-|tailscale|zerotier|utun|tun\d|tap\d|loopback/i

function subnetPriority(entry) {
  let score = 0
  if (VIRTUAL_IFACE_PATTERN.test(entry.name)) score += 100
  if (entry.address.startsWith('192.168.')) score -= 20
  else if (entry.address.startsWith('10.')) score -= 10
  else if (entry.address.startsWith('172.')) score += 5
  if (entry.address.endsWith('.1')) score += 15
  return score
}

function ipv4ToUint32(ip) {
  const base = ip.split('.').map(Number)
  return ((base[0] << 24) | (base[1] << 16) | (base[2] << 8) | base[3]) >>> 0
}

function uint32ToIpv4(num) {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.')
}

function cidrNetwork(ip, prefix) {
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0
  return `${uint32ToIpv4((ipv4ToUint32(ip) & mask) >>> 0)}/${prefix}`
}

export function detectLocalSubnets() {
  const interfaces = os.networkInterfaces()
  const seen = new Set()
  const subnets = []
  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue
      if (!isPrivateIpv4(entry.address)) continue
      const cidrPrefix = Number(String(entry.cidr || '').split('/')[1])
      const prefix =
        Number.isInteger(cidrPrefix) && cidrPrefix >= MIN_CIDR_PREFIX && cidrPrefix <= 32
          ? cidrPrefix
          : 24
      const subnet = cidrNetwork(entry.address, prefix)
      if (seen.has(subnet)) continue
      seen.add(subnet)
      subnets.push({ subnet, address: entry.address, name })
    }
  }
  subnets.sort((a, b) => subnetPriority(a) - subnetPriority(b))
  if (!subnets.length) {
    subnets.push({ subnet: '127.0.0.1/32', address: '127.0.0.1', name: 'loopback' })
  }
  return subnets
}

function parseSingleSubnetToken(raw) {
  if (raw.includes('/')) {
    const parts = raw.split('/')
    if (parts.length !== 2) throw new Error('网段格式不对，如 192.168.0.0/22')
    const [ip, prefixStr] = parts
    const prefix = Number(prefixStr)
    if (
      !isPrivateIpv4(ip) ||
      !Number.isInteger(prefix) ||
      prefix < MIN_CIDR_PREFIX ||
      prefix > 32
    ) {
      throw new Error(`仅支持局域网 /${MIN_CIDR_PREFIX} 到 /32 网段`)
    }
    if (prefix === 32) return [ip]
    const ipNum = ipv4ToUint32(ip)
    const mask = (~0 << (32 - prefix)) >>> 0
    const network = (ipNum & mask) >>> 0
    const size = 1 << (32 - prefix)
    const start = size > 2 ? 1 : 0
    const end = size > 2 ? size - 1 : size
    const hosts = []
    for (let i = start; i < end && hosts.length < MAX_HOSTS; i += 1) {
      const candidate = uint32ToIpv4((network + i) >>> 0)
      if (!isPrivateIpv4(candidate)) throw new Error('仅支持局域网地址')
      hosts.push(candidate)
    }
    return hosts
  }
  const fullRangeMatch = /^(\d{1,3}(?:\.\d{1,3}){3})\s*-\s*(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw)
  if (fullRangeMatch) {
    const [, startIp, endIp] = fullRangeMatch
    if (!isPrivateIpv4(startIp) || !isPrivateIpv4(endIp)) {
      throw new Error('仅支持局域网地址')
    }
    const startNum = ipv4ToUint32(startIp)
    const endNum = ipv4ToUint32(endIp)
    if (startNum > endNum) throw new Error('起始 IP 不能大于结束 IP')
    if (endNum - startNum + 1 > MAX_HOSTS) {
      throw new Error(`单次最多扫描 ${MAX_HOSTS} 个地址`)
    }
    const hosts = []
    for (let addr = startNum; addr <= endNum; addr += 1) {
      const candidate = uint32ToIpv4(addr >>> 0)
      if (!isPrivateIpv4(candidate)) throw new Error('仅支持局域网地址')
      hosts.push(candidate)
    }
    return hosts
  }
  const rangeMatch = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.(\d{1,3})-(\d{1,3})$/.exec(raw)
  if (rangeMatch) {
    const [, prefix, startStr, endStr] = rangeMatch
    const start = Number(startStr)
    const end = Number(endStr)
    if (start < 1 || end > 254 || start > end) {
      throw new Error('IP 范围需在 1-254 之间')
    }
    const hosts = []
    for (let i = start; i <= end && hosts.length < MAX_HOSTS; i += 1) {
      const candidate = `${prefix}.${i}`
      if (!isPrivateIpv4(candidate)) throw new Error('仅支持局域网地址')
      hosts.push(candidate)
    }
    return hosts
  }
  if (isPrivateIpv4(raw)) return [raw]
  throw new Error('请输入局域网地址或网段（如 192.168.0.0/22）')
}

export function parseSubnet(input) {
  const tokens = String(input || '')
    .split(/[\s,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
  if (!tokens.length) throw new Error('请输入扫描网段')
  const seen = new Set()
  const hosts = []
  for (const token of tokens) {
    for (const host of parseSingleSubnetToken(token)) {
      if (seen.has(host)) continue
      seen.add(host)
      hosts.push(host)
      if (hosts.length > MAX_HOSTS) {
        throw new Error(`单次最多扫描 ${MAX_HOSTS} 个地址`)
      }
    }
  }
  return hosts
}

export function parsePorts(input) {
  if (!input || !String(input).trim()) return [...DEFAULT_PORTS]
  const rawList = String(input)
    .split(/[\s,，]+/)
    .filter(Boolean)
  const ports = []
  const seen = new Set()
  for (const item of rawList) {
    const port = Number(item)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`无效端口：${item}`)
    }
    if (!seen.has(port)) {
      seen.add(port)
      ports.push(port)
      if (ports.length >= MAX_PORTS) break
    }
  }
  if (!ports.length) return [...DEFAULT_PORTS]
  return ports
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
}

export function extractHtmlMeta(html, finalUrl) {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : ''
  let iconUrl = ''
  const linkRegex = /<link\b[^>]*>/gi
  let match
  while ((match = linkRegex.exec(html)) !== null) {
    const tag = match[0]
    const relMatch = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
    const rel = (relMatch?.[1] || relMatch?.[2] || relMatch?.[3] || '').toLowerCase()
    if (!/\bicon\b/.test(rel)) continue
    const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
    const href = hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || ''
    if (!href || href.startsWith('data:')) continue
    try {
      iconUrl = new URL(href, finalUrl).href
      break
    } catch {
      // Ignore malformed icon URL
    }
  }
  if (!iconUrl) {
    try {
      iconUrl = new URL('/favicon.ico', finalUrl).href
    } catch {
      iconUrl = ''
    }
  }
  return { title, iconUrl }
}

export function isEmbeddable(headers) {
  const xfo = String(headers['x-frame-options'] || '').toLowerCase()
  if (xfo.includes('deny') || xfo.includes('sameorigin')) return false
  const csp = String(headers['content-security-policy'] || '').toLowerCase()
  const faMatch = /frame-ancestors\s+([^;]+)/i.exec(csp)
  if (faMatch) {
    const directive = faMatch[1].trim()
    if (directive === "'none'" || directive === "'self'" || !directive.includes('*')) {
      return false
    }
  }
  return true
}

export function inferGroup(title, url) {
  const text = `${title} ${url}`.toLowerCase()
  if (/jenkins|gitlab|gitea|gogs|sonarqube|drone|vite|storybook|ci|git/.test(text)) return '开发'
  if (
    /grafana|prometheus|kibana|zabbix|alert|monitor|uptime|release|deploy|harbor|portainer|cmdb|k8s/.test(
      text,
    )
  ) {
    return '运维'
  }
  if (/confluence|wiki|jira|notion|outline|bookstack|doc|redmine|zentao|oa|erp|crm/.test(text)) {
    return '业务'
  }
  return '运维'
}

function checkTcpPort(host, port, timeoutMs, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false)
      return
    }
    const socket = net.createConnection({ host, port })
    let settled = false
    const finish = (open) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      socket.destroy()
      resolve(open)
    }
    const onAbort = () => finish(false)
    signal?.addEventListener('abort', onAbort, { once: true })
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

function requestLanUrl(
  targetUrl,
  { timeoutMs = 1500, maxBytes = MAX_HTML_BYTES, signal, redirects = 2 } = {},
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('aborted'))
      return
    }
    let parsed
    try {
      parsed = new URL(targetUrl)
    } catch {
      reject(new Error('invalid_url'))
      return
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      reject(new Error('unsupported_protocol'))
      return
    }
    if (!isAllowedLanHost(parsed.hostname)) {
      reject(new Error('host_not_allowed'))
      return
    }
    const client = parsed.protocol === 'https:' ? https : http
    const req = client.request(
      parsed,
      {
        method: 'GET',
        timeout: timeoutMs,
        rejectUnauthorized: false,
        headers: {
          'User-Agent': 'WebHome-LAN-Discovery/1.0',
          Accept: 'text/html,application/xhtml+xml,image/*,*/*;q=0.8',
        },
      },
      (res) => {
        const status = res.statusCode || 0
        const location = res.headers.location
        if (status >= 300 && status < 400 && location && redirects > 0) {
          res.resume()
          try {
            const nextUrl = new URL(location, parsed.href).href
            requestLanUrl(nextUrl, {
              timeoutMs,
              maxBytes,
              signal,
              redirects: redirects - 1,
            })
              .then(resolve)
              .catch(reject)
          } catch {
            reject(new Error('bad_redirect'))
          }
          return
        }
        const chunks = []
        let total = 0
        res.on('data', (chunk) => {
          total += chunk.length
          if (total <= maxBytes) chunks.push(chunk)
          else {
            chunks.push(chunk.subarray(0, Math.max(0, maxBytes - (total - chunk.length))))
            req.destroy()
          }
        })
        res.on('end', () => {
          resolve({
            url: parsed.href,
            status,
            headers: res.headers,
            body: Buffer.concat(chunks),
          })
        })
        res.on('close', () => {
          if (total > maxBytes) {
            resolve({
              url: parsed.href,
              status,
              headers: res.headers,
              body: Buffer.concat(chunks),
            })
          }
        })
        res.on('error', reject)
      },
    )
    const onAbort = () => {
      req.destroy(new Error('aborted'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', (error) => {
      signal?.removeEventListener('abort', onAbort)
      reject(error)
    })
    req.on('close', () => signal?.removeEventListener('abort', onAbort))
    req.end()
  })
}

export async function fetchSiteMeta(rawUrl, options = {}) {
  const response = await requestLanUrl(rawUrl, {
    timeoutMs: options.timeoutMs ?? 1500,
    maxBytes: MAX_HTML_BYTES,
    signal: options.signal,
  })
  const contentType = String(response.headers['content-type'] || '').toLowerCase()
  const isHtml = contentType.includes('text/html') || contentType.includes('application/xhtml')
  const html = isHtml ? response.body.toString('utf8') : ''
  const { title, iconUrl } = isHtml
    ? extractHtmlMeta(html, response.url)
    : { title: '', iconUrl: new URL('/favicon.ico', response.url).href }
  const parsedFinal = new URL(response.url)
  const favicon =
    iconUrl && isAllowedLanHost(new URL(iconUrl).hostname)
      ? `/__lan/favicon?url=${encodeURIComponent(iconUrl)}`
      : undefined
  return {
    url: response.url,
    host: parsedFinal.host,
    title: title || parsedFinal.host,
    favicon,
    embeddable: isEmbeddable(response.headers),
    group: inferGroup(title, response.url),
    status: response.status,
  }
}

export async function probeWebEndpoint(host, port, options = {}) {
  const tcpTimeoutMs = options.tcpTimeoutMs ?? 350
  const httpTimeoutMs = options.httpTimeoutMs ?? 1200
  const open = await checkTcpPort(host, port, tcpTimeoutMs, options.signal)
  if (!open) return null
  const protocols = HTTPS_PORTS.has(port) ? ['https', 'http'] : ['http', 'https']
  for (const protocol of protocols) {
    const suffix =
      (protocol === 'http' && port === 80) || (protocol === 'https' && port === 443)
        ? ''
        : `:${port}`
    const candidateUrl = `${protocol}://${host}${suffix}/`
    try {
      const meta = await fetchSiteMeta(candidateUrl, {
        timeoutMs: httpTimeoutMs,
        signal: options.signal,
      })
      if (meta.status >= 100 && meta.status < 600) {
        return meta
      }
    } catch {
      // Try alternate scheme or skip non-HTTP service
    }
  }
  return null
}

function writeJson(res, statusCode, payload) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

function sendSse(res, event, data) {
  if (res.writableEnded) return
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

export async function fetchLanFavicon(targetUrl, options = {}) {
  const response = await requestLanUrl(targetUrl, {
    timeoutMs: options.timeoutMs ?? 2000,
    maxBytes: MAX_FAVICON_BYTES,
    signal: options.signal,
  })
  const contentType = String(response.headers['content-type'] || '')
  const lower = contentType.toLowerCase()
  const allowedType = lower.startsWith('image/') || lower.includes('svg') || lower.includes('icon')
  if (response.status >= 400 || !response.body.length || !allowedType) {
    return null
  }
  return {
    contentType,
    body: response.body,
  }
}

export async function handleLanRequest(req, res) {
  const urlString = req.url || ''
  if (!urlString.startsWith('/__lan/')) return false
  const parsed = new URL(urlString, 'http://localhost')

  if (parsed.pathname === '/__lan/info') {
    writeJson(res, 200, {
      subnets: detectLocalSubnets(),
      defaultPorts: DEFAULT_PORTS,
    })
    return true
  }

  if (parsed.pathname === '/__lan/meta') {
    const target = parsed.searchParams.get('url') || ''
    try {
      const meta = await fetchSiteMeta(target, { timeoutMs: 1800 })
      writeJson(res, 200, meta)
    } catch (error) {
      const code = error instanceof Error && error.message === 'host_not_allowed' ? 403 : 400
      writeJson(res, code, { error: error instanceof Error ? error.message : 'fetch_failed' })
    }
    return true
  }

  if (parsed.pathname === '/__lan/favicon') {
    const target = parsed.searchParams.get('url') || ''
    try {
      const response = await requestLanUrl(target, {
        timeoutMs: 2000,
        maxBytes: MAX_FAVICON_BYTES,
      })
      const contentType = String(response.headers['content-type'] || '').toLowerCase()
      const allowedType =
        contentType.startsWith('image/') ||
        contentType.includes('svg') ||
        contentType.includes('icon')
      if (response.status >= 400 || !response.body.length || !allowedType) {
        res.statusCode = 404
        res.end()
        return true
      }
      res.statusCode = 200
      res.setHeader('Content-Type', response.headers['content-type'])
      res.setHeader('Cache-Control', 'public, max-age=3600')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.end(response.body)
    } catch {
      res.statusCode = 404
      res.end()
    }
    return true
  }

  if (parsed.pathname === '/__lan/scan') {
    let hosts
    let ports
    try {
      const defaultSubnet = detectLocalSubnets()[0]?.subnet || '127.0.0.1/32'
      hosts = parseSubnet(parsed.searchParams.get('subnet') || defaultSubnet)
      ports = parsePorts(parsed.searchParams.get('ports'))
    } catch (error) {
      writeJson(res, 400, { error: error instanceof Error ? error.message : 'invalid_params' })
      return true
    }

    res.statusCode = 200
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders?.()

    const controller = new AbortController()
    req.on('close', () => controller.abort())

    const tasks = []
    for (const host of hosts) {
      for (const port of ports) {
        tasks.push([host, port])
      }
    }
    const total = tasks.length
    let scanned = 0
    let found = 0
    let cursor = 0
    const seenUrls = new Set()
    const maxConcurrency = hosts.length > 256 ? 128 : 64
    const tcpTimeoutMs = hosts.length > 256 ? 250 : 350
    const progressStep = hosts.length > 256 ? 32 : 12
    const concurrency = Math.min(maxConcurrency, Math.max(1, total))

    sendSse(res, 'progress', { scanned: 0, total, found: 0 })

    const worker = async () => {
      while (cursor < tasks.length && !controller.signal.aborted) {
        const index = cursor
        cursor += 1
        const [host, port] = tasks[index]
        const service = await probeWebEndpoint(host, port, {
          tcpTimeoutMs,
          signal: controller.signal,
        })
        scanned += 1
        if (service && !seenUrls.has(service.url)) {
          seenUrls.add(service.url)
          found += 1
          sendSse(res, 'service', service)
        }
        if (scanned % progressStep === 0 || scanned === total) {
          sendSse(res, 'progress', { scanned, total, found })
        }
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()))
    if (!controller.signal.aborted) {
      sendSse(res, 'done', { scanned, total, found })
    }
    res.end()
    return true
  }

  writeJson(res, 404, { error: 'not_found' })
  return true
}

export function lanScannerPlugin() {
  const attach = (middlewares) => {
    middlewares.use((req, res, next) => {
      handleLanRequest(req, res)
        .then((handled) => {
          if (!handled) next()
        })
        .catch(() => {
          if (!res.headersSent) writeJson(res, 500, { error: 'internal_error' })
          else res.end()
        })
    })
  }
  return {
    name: 'web-home-lan-scanner',
    configureServer(server) {
      attach(server.middlewares)
    },
    configurePreviewServer(server) {
      attach(server.middlewares)
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8787)
  const server = http.createServer((req, res) => {
    handleLanRequest(req, res)
      .then((handled) => {
        if (!handled) writeJson(res, 404, { error: 'not_found' })
      })
      .catch(() => writeJson(res, 500, { error: 'internal_error' }))
  })
  server.listen(port, '127.0.0.1', () => {
    console.log(`LAN discovery server listening on http://127.0.0.1:${port}`)
  })
}

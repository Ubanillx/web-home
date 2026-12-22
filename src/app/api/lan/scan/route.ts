import {
  detectLocalSubnets,
  parsePorts,
  parseSubnet,
  probeWebEndpoint,
} from '../../../../../server/lan-scanner.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const encoder = new TextEncoder()

function sseChunk(event: string, data: unknown) {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  let hosts: string[]
  let ports: number[]
  try {
    const defaultSubnet = detectLocalSubnets()[0]?.subnet || '127.0.0.1/32'
    hosts = parseSubnet(searchParams.get('subnet') || defaultSubnet)
    ports = parsePorts(searchParams.get('ports'))
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'invalid_params' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const abortController = new AbortController()
  const onAbort = () => abortController.abort()
  request.signal.addEventListener('abort', onAbort, { once: true })

  const tasks: Array<[string, number]> = []
  for (const host of hosts) {
    for (const port of ports) {
      tasks.push([host, port])
    }
  }
  const total = tasks.length
  const maxConcurrency = hosts.length > 256 ? 128 : 64
  const tcpTimeoutMs = hosts.length > 256 ? 250 : 350
  const progressStep = hosts.length > 256 ? 32 : 12
  const concurrency = Math.min(maxConcurrency, Math.max(1, total))

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false
      const enqueue = (event: string, data: unknown) => {
        if (closed || abortController.signal.aborted) return
        try {
          controller.enqueue(sseChunk(event, data))
        } catch {
          closed = true
          abortController.abort()
        }
      }

      let scanned = 0
      let found = 0
      let cursor = 0
      const seenUrls = new Set<string>()

      enqueue('progress', { scanned: 0, total, found: 0 })

      const worker = async () => {
        while (cursor < tasks.length && !abortController.signal.aborted) {
          const index = cursor
          cursor += 1
          const pair = tasks[index]
          if (!pair) break
          const [host, port] = pair
          const service = await probeWebEndpoint(host, port, {
            tcpTimeoutMs,
            signal: abortController.signal,
          })
          scanned += 1
          if (service && !seenUrls.has(service.url)) {
            seenUrls.add(service.url)
            found += 1
            enqueue('service', service)
          }
          if (scanned % progressStep === 0 || scanned === total) {
            enqueue('progress', { scanned, total, found })
          }
        }
      }

      try {
        await Promise.all(Array.from({ length: concurrency }, () => worker()))
        if (!abortController.signal.aborted) {
          enqueue('done', { scanned, total, found })
        }
      } finally {
        request.signal.removeEventListener('abort', onAbort)
        if (!closed) {
          closed = true
          try {
            controller.close()
          } catch {
            // Stream already closed by consumer disconnect.
          }
        }
      }
    },
    cancel() {
      abortController.abort()
    },
  })

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}

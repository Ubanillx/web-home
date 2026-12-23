import { readDirectory, updateDirectory } from '../../../../server/directory'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }

export function GET() {
  try {
    return Response.json(readDirectory(), { headers })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}

export async function PUT(request: Request) {
  const source = request.headers.get('sec-fetch-site')
  if (source && source !== 'same-origin') return new Response(null, { status: 403 })
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return new Response(null, { status: 415 })
  }
  const body = await request.text()
  if (Buffer.byteLength(body) > 1024 * 1024) return new Response(null, { status: 413 })
  let change: unknown
  try {
    change = JSON.parse(body)
  } catch {
    return new Response(null, { status: 400 })
  }
  try {
    const { status, directory } = updateDirectory(change)
    return Response.json(directory ?? null, { status, headers })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}

import { fetchSiteMeta } from '../../../../../server/lan-scanner.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const target = searchParams.get('url') || ''
  try {
    const meta = await fetchSiteMeta(target, { timeoutMs: 1800, signal: request.signal })
    return Response.json(meta, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'fetch_failed'
    const status = message === 'host_not_allowed' ? 403 : 400
    return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
  }
}

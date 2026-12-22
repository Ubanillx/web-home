import { fetchLanFavicon } from '../../../../../server/lan-scanner.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const target = searchParams.get('url') || ''
  try {
    const icon = await fetchLanFavicon(target, { timeoutMs: 2000, signal: request.signal })
    if (!icon) {
      return new Response(null, { status: 404 })
    }
    return new Response(new Uint8Array(icon.body), {
      status: 200,
      headers: {
        'Content-Type': icon.contentType,
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}

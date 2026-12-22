import { DEFAULT_PORTS, detectLocalSubnets } from '../../../../../server/lan-scanner.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function GET() {
  return Response.json(
    {
      subnets: detectLocalSubnets(),
      defaultPorts: DEFAULT_PORTS,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

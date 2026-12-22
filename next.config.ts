import type { NextConfig } from 'next'

const config: NextConfig = {
  output: 'standalone',
  devIndicators: false,
  poweredByHeader: false,
  productionBrowserSourceMaps: ['development', 'test'].includes(
    process.env.NEXT_PUBLIC_APP_ENV ?? '',
  ),
  async rewrites() {
    return [{ source: '/__lan/:path*', destination: '/api/lan/:path*' }]
  },
}

export default config

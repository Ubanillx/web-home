const publicEnv = {
  MODE: process.env.NODE_ENV,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  NEXT_PUBLIC_APP_TITLE: process.env.NEXT_PUBLIC_APP_TITLE,
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
  NEXT_PUBLIC_API_PROXY_TARGET: process.env.NEXT_PUBLIC_API_PROXY_TARGET,
  NEXT_PUBLIC_ENABLE_MOCK: process.env.NEXT_PUBLIC_ENABLE_MOCK,
  NEXT_PUBLIC_SHOW_ENV_BANNER: process.env.NEXT_PUBLIC_SHOW_ENV_BANNER,
}

type EnvInput = Partial<Record<keyof typeof publicEnv, string>>

function readMode(value?: string) {
  const mode = value?.trim().toLowerCase()
  if (mode === 'development' || mode === 'test' || mode === 'production') return mode
}

function readFlag(value: string | undefined, fallback: boolean) {
  const flag = value?.trim().toLowerCase()
  if (!flag) return fallback
  if (['true', '1', 'yes', 'on'].includes(flag)) return true
  if (['false', '0', 'no', 'off'].includes(flag)) return false
  return fallback
}

export function parseEnv(source: EnvInput) {
  const appEnv = readMode(source.NEXT_PUBLIC_APP_ENV) ?? readMode(source.MODE) ?? 'production'
  return {
    appTitle: source.NEXT_PUBLIC_APP_TITLE?.trim() || 'TOPMAX网址导航',
    appEnv,
    apiBaseUrl: source.NEXT_PUBLIC_API_BASE_URL?.trim() || '/api',
    apiProxyTarget: source.NEXT_PUBLIC_API_PROXY_TARGET?.trim() || '',
    enableMock: readFlag(source.NEXT_PUBLIC_ENABLE_MOCK, false),
    showEnvBanner: readFlag(source.NEXT_PUBLIC_SHOW_ENV_BANNER, appEnv !== 'production'),
  } as const
}

export const env = parseEnv(publicEnv)
export const isDevEnv = env.appEnv === 'development'
export const isTestEnv = env.appEnv === 'test'
export const isProdEnv = env.appEnv === 'production'

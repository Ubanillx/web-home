type EnvInput = Partial<Record<Extract<keyof ImportMetaEnv, `VITE_${string}`> | 'MODE', string>>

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
  const appEnv = readMode(source.VITE_APP_ENV) ?? readMode(source.MODE) ?? 'production'
  return {
    appTitle: source.VITE_APP_TITLE?.trim() || 'TOPMAX网址导航',
    appEnv,
    apiBaseUrl: source.VITE_API_BASE_URL?.trim() || '/api',
    apiProxyTarget: source.VITE_API_PROXY_TARGET?.trim() || '',
    enableMock: readFlag(source.VITE_ENABLE_MOCK, false),
    showEnvBanner: readFlag(source.VITE_SHOW_ENV_BANNER, appEnv !== 'production'),
  } as const
}

export const env = parseEnv(import.meta.env)
export const isDevEnv = env.appEnv === 'development'
export const isTestEnv = env.appEnv === 'test'
export const isProdEnv = env.appEnv === 'production'

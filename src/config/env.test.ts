import { describe, expect, it } from 'vitest'
import { env, isDevEnv, isTestEnv, isProdEnv, parseEnv } from '@/config/env'

describe('环境配置', () => {
  it.each(['development', 'test', 'production'])('解析 %s 并优先采用显式配置', (mode) => {
    const result = parseEnv({ MODE: 'test', VITE_APP_ENV: ' ' + mode.toUpperCase() + ' ' })
    expect(result.appEnv).toBe(mode)
    expect(result.showEnvBanner).toBe(mode !== 'production')
  })
  it('无效的环境名回退到 Vite 模式，未知模式使用生产默认值', () => {
    expect(parseEnv({ VITE_APP_ENV: 'demo', MODE: 'development' }).appEnv).toBe('development')
    expect(parseEnv({ MODE: 'unknown', VITE_APP_TITLE: ' ', VITE_API_BASE_URL: '' })).toEqual({
      appTitle: 'TOPMAX网址导航',
      appEnv: 'production',
      apiBaseUrl: '/api',
      apiProxyTarget: '',
      enableMock: false,
      showEnvBanner: false,
    })
  })
  it('清理应用名、API 和代理地址的首尾空白', () => {
    expect(
      parseEnv({
        VITE_APP_TITLE: ' Portal ',
        VITE_API_BASE_URL: ' /v2 ',
        VITE_API_PROXY_TARGET: ' http://localhost:9000 ',
      }),
    ).toMatchObject({
      appTitle: 'Portal',
      apiBaseUrl: '/v2',
      apiProxyTarget: 'http://localhost:9000',
    })
  })
  it.each(['1', 'true', ' YES ', 'On'])('识别开启值 %s', (value) => {
    expect(parseEnv({ VITE_ENABLE_MOCK: value }).enableMock).toBe(true)
  })
  it.each(['0', 'false', ' No ', 'OFF'])('识别关闭值 %s', (value) => {
    expect(parseEnv({ MODE: 'test', VITE_SHOW_ENV_BANNER: value }).showEnvBanner).toBe(false)
  })
  it('未知布尔值和空白采用各自的默认值', () => {
    expect(
      parseEnv({ MODE: 'test', VITE_SHOW_ENV_BANNER: '?', VITE_ENABLE_MOCK: ' ' }),
    ).toMatchObject({ showEnvBanner: true, enableMock: false })
  })
  it('Vitest 使用测试环境', () => {
    expect(env.appEnv).toBe('test')
    expect([isDevEnv, isTestEnv, isProdEnv]).toEqual([false, true, false])
  })
})

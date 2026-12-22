/// <reference types="vite/client" />

interface ViteTypeOptions {
  strictImportMetaEnv: unknown
}
interface ImportMetaEnv {
  readonly VITE_APP_TITLE?: string
  readonly VITE_APP_ENV?: 'development' | 'test' | 'production'
  readonly VITE_API_BASE_URL?: string
  readonly VITE_API_PROXY_TARGET?: string
  readonly VITE_ENABLE_MOCK?: string
  readonly VITE_SHOW_ENV_BANNER?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}

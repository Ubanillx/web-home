import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { lanScannerPlugin } from './server/lan-scanner.mjs'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_API_PROXY_TARGET?.trim()
  const baseUrl = env.VITE_API_BASE_URL?.trim() || '/api'
  const prefix = baseUrl.replace(/\/+$/, '')
  const useProxy = target && prefix.startsWith('/') && !prefix.startsWith('//')
  return {
    plugins: [react(), lanScannerPlugin()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { proxy: useProxy ? { [prefix]: { target, changeOrigin: true } } : undefined },
    build: { sourcemap: mode !== 'production' },
  }
})

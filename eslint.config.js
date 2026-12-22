import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  globalIgnores([
    '.next/**',
    'next-env.d.ts',
    'dist/**',
    'coverage/**',
    'reports/**',
    'release/**',
    '.ci/**',
    '.pnpm-store/**',
    '.oil-ui/**',
  ]),
  ...nextVitals,
  ...nextTs,
  {
    files: ['server/**/*.mjs', 'scripts/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    // Browser-loaded favicons and the original ICO keep their native URL and format.
    files: ['src/components/{QuickSwitch,SiteBadge,TabBar}.tsx'],
    rules: { '@next/next/no-img-element': 'off' },
  },
])

import { cp } from 'node:fs/promises'

// Next leaves both directories out of standalone builds by default.
await cp('public', '.next/standalone/public', { recursive: true })
await cp('.next/static', '.next/standalone/.next/static', { recursive: true })

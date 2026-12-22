import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import '@radix-ui/themes/styles.css'
import '@/styles.css'
import { env } from '@/config/env'

export const metadata: Metadata = {
  title: env.appTitle,
  icons: { icon: '/brand/topmax-icon.ico' },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <div id="root">{children}</div>
      </body>
    </html>
  )
}

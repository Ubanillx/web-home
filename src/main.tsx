import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@radix-ui/themes/styles.css'
import '@/styles.css'
import App from '@/App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.frameElement?.hasAttribute('data-workbench-site') ? (
      <p>该网址指向当前导航页本身，请换一个网址。</p>
    ) : (
      <App />
    )}
  </StrictMode>,
)

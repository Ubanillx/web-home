import App from '@/App'
import { readDirectory } from '../../server/directory'

export const dynamic = 'force-dynamic'

export default function Page() {
  return <App initialDirectory={readDirectory()} />
}

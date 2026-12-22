import { Dialog } from '@radix-ui/themes'
import { env } from '@/config/env'

const labels = { development: '开发环境', test: '测试环境', production: '生产环境' }

type Props = { restoreFocus: () => void; open: boolean; onOpenChange: (open: boolean) => void }

export function ConfigDialog({ restoreFocus, open, onOpenChange }: Props) {
  const label = labels[env.appEnv]
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          restoreFocus()
        }}
        className="sheet"
        maxWidth="540px"
      >
        <Dialog.Title mb="0">环境信息</Dialog.Title>
        <div className="sheet-body">
          <Dialog.Description size="2">
            {label} · {env.appTitle}
          </Dialog.Description>
          <pre>{JSON.stringify(env, null, 2)}</pre>
        </div>
        <footer>
          <Dialog.Close>
            <button className="action primary">关闭</button>
          </Dialog.Close>
        </footer>
      </Dialog.Content>
    </Dialog.Root>
  )
}

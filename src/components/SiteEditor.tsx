import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertDialog, Dialog } from '@radix-ui/themes'
import { CheckIcon, Cross2Icon } from '@radix-ui/react-icons'
import { createId, normalizeUrl, siteGroups, validUrl, type Site } from '@/config/sites'
import { SiteBadge } from './SiteBadge'

type Props = {
  site?: Site
  groups: string[]
  selectedGroups: string[]
  close: () => void
  stale: boolean
  saveError: string
  save: (site: Site) => Promise<boolean>
  remove: (id: string) => Promise<boolean>
}

export function SiteEditor({
  site,
  groups,
  selectedGroups,
  close,
  save,
  remove,
  saveError,
  stale,
}: Props) {
  const [saving, setSaving] = useState(false)
  const urlField = useRef<HTMLInputElement>(null)
  const [trigger] = useState(() => document.activeElement)
  const [customName, setName] = useState<string>()
  const [metadata, setMetadata] = useState<{
    url: string
    title: string
    favicon?: string
    embeddable?: boolean
  }>()
  const [url, setUrl] = useState(site?.url ?? '')
  const address = normalizeUrl(url)
  const detected = metadata?.url === address ? metadata : undefined
  const localAddress =
    address && new URL(address, location.origin).origin === location.origin ? address : ''
  const sameUrl = address === site?.url
  const name = customName ?? (sameUrl ? site.name : detected?.title) ?? ''
  const favicon = sameUrl && site.favicon ? site.favicon : detected?.favicon
  useEffect(() => {
    if (!address) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        if (localAddress) {
          const response = await fetch(localAddress, {
            signal: controller.signal,
            mode: 'same-origin',
            redirect: 'error',
          })
          if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return
          const doc = new DOMParser().parseFromString(await response.text(), 'text/html')
          const href = doc.querySelector('link[rel~="icon" i]')?.getAttribute('href')
          const icon =
            href && URL.canParse(href, response.url) ? new URL(href, response.url).href : undefined
          if (!controller.signal.aborted)
            setMetadata({
              url: address,
              title: doc.title.trim(),
              favicon: icon && validUrl(icon) ? icon : undefined,
            })
          return
        }
        const metaRes = await fetch(`/api/lan/meta?url=${encodeURIComponent(address)}`, {
          signal: controller.signal,
        })
        if (!metaRes.ok || !metaRes.headers.get('content-type')?.includes('application/json'))
          return
        const data = (await metaRes.json()) as {
          title?: string
          favicon?: string
          embeddable?: boolean
        }
        if (!controller.signal.aborted && data.title) {
          setMetadata({
            url: address,
            title: data.title,
            favicon: data.favicon,
            embeddable: data.embeddable,
          })
        }
      } catch {
        // A user can still name and save the site manually.
      }
    }, 350)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [address, localAddress])
  const [chosenGroups, setChosenGroups] = useState<string[]>(() =>
    site ? siteGroups(site) : selectedGroups.length ? [...selectedGroups] : [groups[0] || '业务'],
  )
  const [customGroup, setCustomGroup] = useState('')
  const [touched, setTouched] = useState({ name: false, url: false, group: false })
  const extraGroups = customGroup
    .split(/[,，、]/)
    .map((item) => item.trim())
    .filter(Boolean)
  const resolvedGroups = [...new Set([...chosenGroups, ...extraGroups])]
  const groupChoices = [...new Set([...groups, ...chosenGroups])]
  const errors = {
    name: name.trim() ? '' : '请填写名称',
    url: address ? '' : '请输入正确的网址',
    group: resolvedGroups.length ? '' : '请至少选一个分类',
  }
  function toggleChoice(item: string) {
    setTouched((prev) => ({ ...prev, group: true }))
    setChosenGroups((prev) =>
      prev.includes(item) ? prev.filter((name) => name !== item) : [...prev, item],
    )
  }
  function commitCustomGroup() {
    if (!extraGroups.length) return
    setChosenGroups((prev) => [...new Set([...prev, ...extraGroups])])
    setCustomGroup('')
    setTouched((prev) => ({ ...prev, group: true }))
  }
  function validation(field: keyof typeof errors) {
    const invalid = touched[field] && !!errors[field]
    return {
      'aria-invalid': invalid,
      'aria-describedby': invalid ? field + '-error' : undefined,
      onBlur: () => setTouched((prev) => ({ ...prev, [field]: true })),
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (stale || saving) return
    const form = event.currentTarget
    const data = new FormData(form)
    const read = (key: string) => String(data.get(key) ?? '').trim()
    setTouched({ name: true, url: true, group: true })
    const first = Object.entries(errors).find(([, message]) => message)?.[0]
    if (first) {
      form.querySelector<HTMLInputElement>('[name="' + first + '"]')?.focus()
      return
    }
    setSaving(true)
    const saved = await save({
      id: site?.id ?? createId(),
      name: name.trim(),
      url: address,
      group: resolvedGroups[0]!,
      groups: resolvedGroups,
      host: sameUrl ? site.host : undefined,
      description: site?.description,
      favicon,
      embeddable: sameUrl ? site.embeddable : detected?.embeddable,
      mode: read('mode') === 'external' ? 'external' : 'iframe',
    })
    setSaving(false)
    if (saved) close()
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !saving) close()
      }}
    >
      <Dialog.Content
        className="sheet"
        maxWidth="510px"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          urlField.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
          else document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
        }}
      >
        <div className="sheet-heading">
          <Dialog.Title mb="0">{site && !site.temporary ? '编辑网站' : '添加网站'}</Dialog.Title>
          <Dialog.Close>
            <button className="icon" aria-label="关闭弹窗">
              <Cross2Icon />
            </button>
          </Dialog.Close>
        </div>
        <form id="site-form" className="sheet-body" onSubmit={submit} noValidate>
          {stale || saveError ? (
            <span role="alert">
              {stale ? '其他人已更新导航，请关闭弹窗后重新编辑。' : saveError}
            </span>
          ) : (
            <span>保存后，所有人都能看到这项修改。</span>
          )}
          <label>
            网址
            <input
              name="url"
              required
              ref={urlField}
              inputMode="url"
              placeholder="例如：192.168.1.20:8080"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              {...validation('url')}
            />
          </label>
          {touched.url && errors.url && (
            <span role="alert" id="url-error">
              {errors.url}
            </span>
          )}
          <label>
            名称{' '}
            {(localAddress || sameUrl || detected?.favicon) && (
              <SiteBadge site={{ url: address, favicon }} />
            )}
            <input
              name="name"
              required
              placeholder="例如：Kibana 日志平台"
              value={name}
              onChange={(event) => setName(event.target.value)}
              {...validation('name')}
            />
          </label>
          {touched.name && errors.name && (
            <span role="alert" id="name-error">
              {errors.name}
            </span>
          )}
          <div className="mode-field">
            <span id="group-label">分类（可多选）</span>
            <div className="pills group-choices" role="group" aria-labelledby="group-label">
              {groupChoices.map((item) => {
                const pressed = chosenGroups.includes(item)
                return (
                  <button
                    key={item}
                    type="button"
                    title={item}
                    aria-pressed={pressed}
                    onClick={() => toggleChoice(item)}
                  >
                    {pressed && <CheckIcon className="choice-check" />}
                    <span className="truncate">{item}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <label>
            新分类（选填）
            <input
              name="group"
              placeholder="输入后回车添加"
              value={customGroup}
              onChange={(event) => setCustomGroup(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && customGroup.trim()) {
                  event.preventDefault()
                  commitCustomGroup()
                }
              }}
              {...validation('group')}
            />
          </label>
          {touched.group && errors.group && (
            <span role="alert" id="group-error">
              {errors.group}
            </span>
          )}
          <div className="mode-field">
            <span id="mode-label">打开方式</span>
            <div className="segments" role="radiogroup" aria-labelledby="mode-label">
              <label>
                <input
                  type="radio"
                  name="mode"
                  value="iframe"
                  defaultChecked={site?.mode !== 'external'}
                />
                页内打开
              </label>
              <label>
                <input
                  type="radio"
                  name="mode"
                  value="external"
                  defaultChecked={site?.mode === 'external'}
                />
                新窗口打开
              </label>
            </div>
          </div>
        </form>
        <footer>
          {site && !site.temporary && (
            <AlertDialog.Root>
              <AlertDialog.Trigger>
                <button className="action danger" disabled={saving || stale}>
                  删除网站
                </button>
              </AlertDialog.Trigger>
              <AlertDialog.Content className="sheet" maxWidth="400px">
                <AlertDialog.Title mb="0">删除「{site.name}」？</AlertDialog.Title>
                <AlertDialog.Description size="2" className="sheet-body">
                  所有人的首页都会移除这个网站，并关闭对应标签。
                </AlertDialog.Description>
                <footer>
                  <AlertDialog.Cancel>
                    <button className="action secondary">取消</button>
                  </AlertDialog.Cancel>
                  <AlertDialog.Action>
                    <button
                      className="action destructive"
                      onClick={async () => {
                        setSaving(true)
                        const removed = await remove(site.id)
                        setSaving(false)
                        if (removed) close()
                      }}
                    >
                      确认删除
                    </button>
                  </AlertDialog.Action>
                </footer>
              </AlertDialog.Content>
            </AlertDialog.Root>
          )}
          <Dialog.Close>
            <button className="action secondary">取消</button>
          </Dialog.Close>
          <button
            className="action primary"
            form="site-form"
            type="submit"
            disabled={saving || stale}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </footer>
      </Dialog.Content>
    </Dialog.Root>
  )
}

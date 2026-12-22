import { useState } from 'react'
import { GlobeIcon } from '@radix-ui/react-icons'
import { siteIcon, type Site } from '@/config/sites'

export function SiteBadge({ site }: { site: Pick<Site, 'url' | 'favicon'> }) {
  const icon = siteIcon(site)
  const [failed, setFailed] = useState<string>()
  return icon && failed !== icon ? (
    <img
      className="site-badge"
      src={icon}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(icon)}
    />
  ) : (
    <GlobeIcon className="site-badge" aria-hidden="true" />
  )
}

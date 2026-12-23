import { useState, useSyncExternalStore } from 'react'

type Preference = 'light' | 'dark' | 'system'
const key = 'web-home:theme'
const query = '(prefers-color-scheme: dark)'

function subscribe(notify: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}

function readPreference(): Preference {
  try {
    const saved = localStorage.getItem(key)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // System appearance also works when storage is disabled.
  }
  return 'system'
}

export function useThemePreference(hydrated: boolean) {
  const dark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
  const [preference, setLocal] = useState<Preference>(() =>
    hydrated ? readPreference() : 'system',
  )
  const theme = preference === 'system' ? (dark ? 'dark' : 'light') : preference

  function setPreference(value: Preference) {
    setLocal(value)
    try {
      localStorage.setItem(key, value)
    } catch {
      // Keep using the selected appearance for this page.
    }
  }

  return { theme, preference, setPreference }
}

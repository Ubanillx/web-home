import { useSyncExternalStore } from 'react'

// React uses the server snapshot during hydration and the browser snapshot after commit.
const subscribe = () => () => {}
const browser = () => true
const server = () => false

export function useHydrated() {
  return useSyncExternalStore(subscribe, browser, server)
}

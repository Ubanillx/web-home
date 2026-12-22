import { useLayoutEffect, useRef, useState } from 'react'
import type { Site } from '@/config/sites'

export function useScrollEdges(sites: Site[]) {
  const ref = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)

  useLayoutEffect(() => {
    const list = ref.current!
    function update() {
      // Ignore the focus-ring padding at either end of the scroll strip.
      setLeft(list.scrollLeft > 3)
      setRight(list.scrollWidth - list.clientWidth - list.scrollLeft > 3)
    }
    const observer = new ResizeObserver(update)
    observer.observe(list)
    for (const item of list.children) observer.observe(item)
    list.addEventListener('scroll', update)
    update()
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', update)
    }
  }, [sites])

  return { ref, left, right }
}

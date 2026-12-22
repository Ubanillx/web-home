import { useEffect, useState } from 'react'

type Props = {
  feedback: { message: string }
  clear: () => void
}

export function BatchFeedback({ feedback, clear }: Props) {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const timer = window.setTimeout(clear, 4500)
    return () => window.clearTimeout(timer)
  }, [feedback, paused, clear])
  return (
    <div
      className="batch-feedback"
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {feedback.message}
    </div>
  )
}

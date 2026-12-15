'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

/** Mounted only for a refused page read. Refresh the current route without replaying an action. */
export default function ReadRetry({ seconds, label }: { seconds: number; label: string }) {
  const router = useRouter()
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    const page = location.pathname + location.search
    const deadline = Date.now() + seconds * 1000
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setLeft(remaining)
      if (remaining > 0) return
      clearInterval(timer)
      if (page === location.pathname + location.search) router.refresh()
    }, 1000)
    return () => clearInterval(timer)
  }, [router, seconds])
  return <span role="timer">{label.replace('{n}', String(left))}</span>
}

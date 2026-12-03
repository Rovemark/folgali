'use client'
// Registers the app router's refresh for the person's gestures (src/lib/social/refresh.ts). Renders nothing.
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { setRefresher } from '@/lib/social/refresh'

export default function RouterRefresher() {
  const router = useRouter()
  useEffect(() => {
    setRefresher(() => router.refresh())
    return () => setRefresher(null)
  }, [router])
  return null
}

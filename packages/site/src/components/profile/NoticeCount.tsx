'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { signedRead } from '@/lib/person/client'
import { noticeCountPath } from '@/lib/person/reads'

const Count = createContext<number | undefined>(undefined)
const MarkSeen = createContext<(seq: number) => void>(() => {})

export const useNoticeCount = (fallback: number) => useContext(Count) ?? fallback
export const useMarkSeen = () => useContext(MarkSeen)

/** Both bells share one signed read. A late response for an older sequence cannot restore a cleared badge. */
export function NoticeCountProvider({ uid, seen, children }: { uid?: string; seen: number; children: ReactNode }) {
  const [marked, setMarked] = useState(0)
  const [result, setResult] = useState<{ since: number; count: number }>()
  const mark = useCallback((seq: number) => setMarked((old) => Math.max(old, seq)), [])
  const since = Math.max(marked, seen)
  useEffect(() => {
    if (!uid) return
    let active = true
    signedRead<{ novas: number }>(noticeCountPath(uid, since)).then(({ novas }) => {
      if (active && Number.isSafeInteger(novas) && novas >= 0) setResult({ since, count: novas })
    }).catch(() => {})
    return () => { active = false }
  }, [uid, since])
  return (
    <MarkSeen.Provider value={mark}>
      <Count.Provider value={uid && result?.since === since ? result.count : undefined}>{children}</Count.Provider>
    </MarkSeen.Provider>
  )
}

export function NoticeBadge({ fallback }: { fallback: number }) {
  const count = useNoticeCount(fallback)
  return count ? <span className="badge-num" aria-hidden>{count > 9 ? '9+' : count}</span> : null
}

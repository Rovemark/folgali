'use client'
// The browser keeps the device key and signs exact relay paths. The existing signed-in session
// carries the short render grants on the server. Nothing is added to the browser's stored data.
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { signReadCredential, storedDevice } from '@/lib/person/device'
import { SIGNED_READS_MAX, isSignable, type SignedRead } from '@/lib/person/signable'

export default function SignedReadsRetry({ paths, cover = false, label, children }: { paths: string[]; cover?: boolean; label: string; children?: ReactNode }) {
  const router = useRouter()
  const [refreshing, startRefresh] = useTransition()
  const [working, setWorking] = useState(cover || !!children)
  const tried = useRef(new Set<string>())
  const key = paths.filter(isSignable).slice(0, SIGNED_READS_MAX).sort().join('\n')
  useEffect(() => {
    let live = true
    async function prepare() {
      const wanted = key.split('\n').filter((path) => path && !tried.current.has(path))
      const device = wanted.length ? await storedDevice() : null
      const uid = device?.attestation?.uid
      if (!live || !uid || !device) return
      const t = Math.floor(Date.now() / 1000)
      const r = await Promise.all(wanted.map(async (path): Promise<SignedRead> => {
        const header = await signReadCredential(device.privateKey, { uid, path, t })
        return [path, t, header.slice(header.lastIndexOf('a=') + 2)]
      }))
      if (!live) return
      for (const path of wanted) tried.current.add(path)
      const response = await fetch('/api/person/read/render', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ u: uid, r }),
      })
      if (response.ok && (await response.json()).refresh === true && live) {
        if (cover) location.reload()
        else startRefresh(() => router.refresh())
      }
    }
    void prepare().catch(() => {}).finally(() => { if (live) setWorking(false) })
    return () => { live = false }
  }, [key, router, cover])
  if ((!cover && !children) || (!working && !refreshing)) return children ?? null
  return (
    <div className="signed-reads-cover" role="status" aria-live="polite">
      <span className="signed-reads-dot" aria-hidden />
      {label}
    </div>
  )
}

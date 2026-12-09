'use client'

/* eslint-disable @next/next/no-img-element -- local decrypted bytes are not available to the image optimizer */
import { useEffect, useRef } from 'react'

export default function PrivateMessageImage({ bytes, label, onLoad }: { bytes: Uint8Array; label: string; onLoad?: () => void }) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const image = ref.current
    if (!image) return
    const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: 'image/jpeg' }))
    image.src = url
    return () => {
      image.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [bytes])
  return <img ref={ref} className="cv-msg-image" alt={label} onLoad={onLoad} loading="lazy" decoding="async" />
}

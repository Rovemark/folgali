'use client'

/* eslint-disable @next/next/no-img-element -- private browser-owned blob, unavailable to the image optimizer */
import { useEffect, useState } from 'react'
import { IMAGE_LIMITS, type NetworkImage } from '@/lib/images'
import { signedRead } from '@/lib/person/client'
import { attachmentImagePath } from '@/lib/person/reads'

const FORMATS = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const

export default function TestimonialImage({ id, image, label }: { id: string; image: NetworkImage; label: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    let blobUrl: string | null = null
    signedRead<{ tipo?: unknown; dados?: unknown }>(attachmentImagePath(id, image.hash)).then(async (value) => {
      const mime = FORMATS[image.formato]
      if (!live || value.tipo !== mime || typeof value.dados !== 'string' || value.dados.length > Math.ceil(1048576 / 3) * 4) return
      const bytes = Uint8Array.from(atob(value.dados), (char) => char.charCodeAt(0))
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('')
      if (!live || hash !== image.hash || bytes.byteLength > IMAGE_LIMITS.bytesMax) return
      blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }))
      setSrc(blobUrl)
    }).catch(() => {})
    return () => {
      live = false
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [id, image.hash, image.formato])

  return src ? <img className="imagem-rede" src={src} alt={image.alt || label} width={image.largura} height={image.altura} decoding="async" /> : null
}

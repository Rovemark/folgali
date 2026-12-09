'use client'

import { useId, useState } from 'react'
import { fmt } from '@/lib/i18n-base'
import type { AttachTexts } from '@/i18n/attach'
import { prepareFile } from '@/lib/person/media'
import { publishAttachment, uploadMedia, type PreparedMedia } from '@/lib/person/client'

export function useSocialAttachment() {
  const [file, setFile] = useState<File | null>(null)
  const [alt, setAlt] = useState('')
  const [pending, setPending] = useState<{ id: string; media: PreparedMedia; alt: string } | null>(null)
  const [retrying, setRetrying] = useState(false)

  async function save(media: NonNullable<typeof pending>): Promise<boolean> {
    try {
      await uploadMedia(media.media)
      await publishAttachment(media.media, media.id, 0, media.alt)
      setPending(null)
      setFile(null)
      setAlt('')
      return true
    } catch {
      setPending(media)
      return false
    }
  }

  async function prepare() {
    if (!file) return null
    const media = await prepareFile(file)
    await uploadMedia(media)
    return { media, alt: alt.trim() }
  }

  async function attach(id: string, prepared: Awaited<ReturnType<typeof prepare>>) {
    if (!prepared) return true
    try {
      await publishAttachment(prepared.media, id, 0, prepared.alt)
      setFile(null)
      setAlt('')
      return true
    } catch {
      setPending({ id, ...prepared })
      return false
    }
  }

  async function retry() {
    if (!pending || retrying) return false
    setRetrying(true)
    try {
      return await save(pending)
    } finally {
      setRetrying(false)
    }
  }

  const clear = () => { setFile(null); setAlt(''); setPending(null) }
  return { file, setFile, alt, setAlt, pending, retrying, prepare, attach, retry, clear }
}

export default function SocialAttachment({ state, t, disabled }: { state: ReturnType<typeof useSocialAttachment>; t: AttachTexts['composer']; disabled?: boolean }) {
  const id = useId()
  return (
    <fieldset className="field" disabled={disabled}>
      <legend>{t.attach}</legend>
      <input id={id} type="file" aria-label={t.attach} accept="image/jpeg,image/png,image/webp" onChange={(event) => state.setFile(event.target.files?.[0] ?? null)} />
      {state.file && (
        <>
          <label htmlFor={`${id}-alt`}>{fmt(t.altLabel, { n: 1 })}</label>
          <input id={`${id}-alt`} type="text" value={state.alt} maxLength={280} onChange={(event) => state.setAlt(event.target.value)} />
        </>
      )}
    </fieldset>
  )
}

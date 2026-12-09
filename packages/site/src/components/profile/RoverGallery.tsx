'use client'

import { useEffect, useState, type FormEvent } from 'react'

type Photo = { hash: string; largura: number; altura: number }
type Album = { fotos: Photo[]; usadas: number; limite: number | null; antes: number | null; planoConfirmado: boolean }

async function fetchAlbum(root: string, before?: number, signal?: AbortSignal): Promise<Album> {
  const res = await fetch(root + (before ? '?antes=' + before : ''), { cache: 'no-store', signal })
  if (!res.ok) throw new Error('gallery unavailable')
  return res.json()
}

const copy = {
  pt: {
    add: 'Adicionar foto', file: 'Foto (JPEG, PNG ou WebP, até 1 MiB)', remove: 'Excluir', confirm: 'Confirmar exclusão', cancel: 'Cancelar',
    empty: 'Seu rover ainda não tem fotos na galeria.', loading: 'Carregando galeria…', more: 'Mais fotos', photo: 'Foto da galeria',
    saved: 'Foto salva.', removed: 'Foto excluída.', duplicate: 'Essa foto já está na galeria.', unavailable: 'Não foi possível carregar a galeria.',
    error: 'Não foi possível concluir a operação.', quota: 'A galeria atingiu a cota. Você ainda pode ver e excluir as fotos salvas.',
    plan: 'Cota do plano indisponível.', limit: 'limite de', unlimited: 'sem teto do plano', photos: 'fotos', large: 'A foto precisa ter até 1 MiB.',
  },
  en: {
    add: 'Add photo', file: 'Photo (JPEG, PNG or WebP, up to 1 MiB)', remove: 'Delete', confirm: 'Confirm deletion', cancel: 'Cancel',
    empty: 'This rover has no gallery photos yet.', loading: 'Loading gallery…', more: 'More photos', photo: 'Gallery photo',
    saved: 'Photo saved.', removed: 'Photo deleted.', duplicate: 'This photo is already in the gallery.', unavailable: 'Could not load the gallery.',
    error: 'Could not finish the operation.', quota: 'The gallery is at its limit. You can still view and delete saved photos.',
    plan: 'Plan limit unavailable.', limit: 'limit of', unlimited: 'no plan limit', photos: 'photos', large: 'The photo must be at most 1 MiB.',
  },
}

export default function RoverGallery({ uid, name, lang }: { uid: string; name: string; lang: 'pt' | 'en' }) {
  const root = '/api/rover/galeria/' + uid
  const t = copy[lang]
  const [album, setAlbum] = useState<Album | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState<string | null>(null)

  async function load(before?: number) {
    const next = await fetchAlbum(root, before)
    setAlbum((current) => ({ ...next, fotos: before && current ? [...current.fotos, ...next.fotos] : next.fotos }))
  }

  useEffect(() => {
    const ctrl = new AbortController()
    void fetchAlbum(root, undefined, ctrl.signal).then(
      (next) => { if (!ctrl.signal.aborted) setAlbum(next) },
      () => { if (!ctrl.signal.aborted) setFailed(true) },
    )
    return () => ctrl.abort()
  }, [root])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const file = new FormData(form).get('foto')
    if (!(file instanceof File) || !file.size) return
    if (file.size > 1048576) { setNotice(t.large); return }
    setBusy(true)
    try {
      const res = await fetch(root, { method: 'PUT', body: file })
      const data = await res.json()
      if (!res.ok) {
        setNotice(data.erro?.codigo === 'limite_de_estrutura' ? t.quota : t.error)
        if (data.erro?.codigo === 'limite_de_estrutura') await load()
        return
      }
      await load()
      form.reset()
      setNotice(data.estado === 'duplicada' ? t.duplicate : t.saved)
    } catch {
      setNotice(t.error)
    } finally {
      setBusy(false)
    }
  }

  async function remove(hash: string) {
    setBusy(true)
    try {
      const res = await fetch(root + '/' + hash, { method: 'DELETE' })
      if (!res.ok) throw new Error('delete refused')
      await load()
      setPending(null)
      setNotice(t.removed)
    } catch {
      setNotice(t.error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="box box-pad" aria-labelledby="gallery-rover-title">
      <h2 id="gallery-rover-title">{name}</h2>
      {failed ? <p role="alert">{t.unavailable}</p> : !album && <p>{t.loading}</p>}
      {album && <>
        <p data-gallery-quota>{album.planoConfirmado ? `${album.usadas} ${t.photos} · ${album.limite === null ? t.unlimited : t.limit + ' ' + album.limite}` : t.plan}</p>
        <form className="gallery-tools" onSubmit={submit}>
          <label htmlFor="gallery-file">{t.file}</label>
          <input id="gallery-file" name="foto" type="file" accept="image/jpeg,image/png,image/webp" required disabled={busy || !album.planoConfirmado} />
          <div><button className="btn btn-primary" disabled={busy || !album.planoConfirmado}>{t.add}</button></div>
        </form>
        {album.limite !== null && album.usadas >= album.limite && <p className="fine">{t.quota}</p>}
        {album.fotos.length === 0 && <p>{t.empty}</p>}
        <ul className="gallery-grid">
          {album.fotos.map((photo, index) => (
            <li key={photo.hash}>
              {/* A private same-origin URL must bypass the public image optimizer. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={root + '/' + photo.hash} alt={`${t.photo} ${index + 1}`} width={photo.largura} height={photo.altura} loading="lazy" />
              <div className="gallery-actions">
                {pending === photo.hash ? <>
                  <button className="btn btn-calm btn-small" disabled={busy} onClick={() => void remove(photo.hash)}>{t.confirm}</button>
                  <button className="btn btn-calm btn-small" disabled={busy} onClick={() => setPending(null)}>{t.cancel}</button>
                </> : <button className="btn btn-calm btn-small" disabled={busy} onClick={() => setPending(photo.hash)}>{t.remove}</button>}
              </div>
            </li>
          ))}
        </ul>
        {album.antes && <button className="btn btn-calm" disabled={busy} onClick={() => {
          setBusy(true)
          void load(album.antes ?? undefined).catch(() => setNotice(t.error)).finally(() => setBusy(false))
        }}>{t.more}</button>}
      </>}
      <p className="gallery-status" role="status">{notice}</p>
    </section>
  )
}

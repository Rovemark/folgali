import 'server-only'
import { createHash } from 'node:crypto'
import { isUid } from '@/lib/domain/ids'
import { relayBase } from './issuers'

export const galleryToken = () => process.env.FOLGALI_ROVER_GALLERY_TOKEN ?? ''
export const validGalleryToken = () => /^[A-Za-z0-9_-]{32,128}$/.test(galleryToken())
const digest = (value: string) => createHash('sha256').update(value).digest('base64url')
export const galleryOwner = (uid: string, person: string) => digest(`folgali/galeria\n${uid}\n${person}`)
export const galleryAccount = (person: string) => digest(`folgali/galeria/conta\n${person}`)
export const GALLERY_PATH = '/interno/folgali/galeria'

/** One idempotent deletion for current rows, plus a paged repair for pre-index albums including unlinked rovers. */
export async function eraseGalleryAccount(person: string): Promise<boolean> {
  if (!galleryToken() && process.env.FOLGALI_PRIVATE_ROVER_GALLERY !== 'sim') return true
  const relay = relayBase()
  if (!relay || !validGalleryToken()) return false
  const base = relay + GALLERY_PATH
  const headers = { authorization: 'Bearer ' + galleryToken() }
  const signal = AbortSignal.timeout(5000)
  const erase = async (rovers: string[]) => {
    const result = await fetch(base + '/conta-apagada', {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ conta: galleryAccount(person), antigos: rovers.map((rover) => ({ rover, titular: galleryOwner(rover, person) })) }),
      cache: 'no-store', redirect: 'error', signal,
    })
    return result.ok && (await result.json()).ok === true
  }
  try {
    if (!await erase([])) return false
    let after = ''
    for (;;) {
      const response = await fetch(base + '/legado?apos=' + after, { headers, cache: 'no-store', redirect: 'error', signal })
      if (!response.ok) return false
      const { rovers } = await response.json()
      if (!Array.isArray(rovers) || rovers.length > 100 || rovers.some((uid, i) => !isUid(uid) || uid <= (i ? rovers[i - 1] : after))) return false
      if (!rovers.length) return true
      if (!await erase(rovers)) return false
      if (rovers.length < 100) return true
      after = rovers.at(-1)
    }
  } catch {
    return false
  }
}

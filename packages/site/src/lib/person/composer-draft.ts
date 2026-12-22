// The post being written, kept on this device only (localStorage, one per person), so a closed tab or a refresh does not lose it.
// Never sent anywhere. Pictures and videos are not kept: only what was typed. Reading never throws: a draft that is crooked, or a
// browser with no storage (private mode), is simply "no draft".
import { TOPIC_RE } from '@/lib/domain/ids'
import { EDIT_LIMITS } from '@/lib/domain/edit'
import { TOPICS_MAX } from './composer-topics'

export interface PostDraft {
  titulo: string
  texto: string
  topicos: string[]
  adulto: boolean
}

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'setItem' | 'removeItem'>

export const EMPTY_DRAFT: PostDraft = { titulo: '', texto: '', topicos: [], adulto: false }

export const draftKey = (uid: string): string => `folgali:rascunho:v1:${uid}`

/** The +18 mark alone is not a draft: there is nothing to keep until something is written. */
export const isEmptyDraft = (d: PostDraft): boolean => !d.titulo.trim() && !d.texto.trim() && d.topicos.length === 0

export function readDraft(storage: Reader | null | undefined, uid: string): PostDraft | null {
  try {
    const raw = storage?.getItem(draftKey(uid))
    if (!raw) return null
    const o: unknown = JSON.parse(raw)
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null
    const r = o as Record<string, unknown>
    const topics = Array.isArray(r.topicos) ? r.topicos.filter((x): x is string => typeof x === 'string' && TOPIC_RE.test(x)) : []
    const draft: PostDraft = {
      titulo: typeof r.titulo === 'string' ? r.titulo.slice(0, EDIT_LIMITS.postagem.titulo?.max ?? 100) : '',
      texto: typeof r.texto === 'string' ? r.texto.slice(0, EDIT_LIMITS.postagem.texto) : '',
      topicos: [...new Set(topics)].slice(0, TOPICS_MAX),
      adulto: r.adulto === true,
    }
    return isEmptyDraft(draft) ? null : draft
  } catch {
    return null
  }
}

/**
 * Keeps the draft and says whether it really did, so the box never claims "saved" when it was not (a browser with no storage, a full
 * one, private mode). An empty draft clears the slot, so nothing stays behind after everything was erased, and answers false too.
 */
export function writeDraft(storage: Writer | null | undefined, uid: string, draft: PostDraft): boolean {
  try {
    if (!storage) return false
    if (isEmptyDraft(draft)) {
      storage.removeItem(draftKey(uid))
      return false
    }
    storage.setItem(draftKey(uid), JSON.stringify(draft))
    return true
  } catch {
    // no room or no storage: the draft is a courtesy, never a reason to stop the person
    return false
  }
}

export function clearDraft(storage: Writer | null | undefined, uid: string): void {
  try {
    storage?.removeItem(draftKey(uid))
  } catch {
    // same as above
  }
}

/** The browser's storage, or null where there is none (private mode, a blocked site). */
export function deviceStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

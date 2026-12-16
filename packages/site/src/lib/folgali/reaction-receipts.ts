import 'server-only'
import { OBJECT_ID } from '@/lib/person/reads'

// Forum replies carry counts but no minhaReacao. Remember only accepted object IDs, never browser
// credentials or envelopes. Route bundles share the process, like the site's network client.
// A receipt is a lookup hint only. Check the live object before showing it or offering removal.
const shared = globalThis as typeof globalThis & { folgaliReactionIds?: Map<string, string> }
const receipts = shared.folgaliReactionIds ??= new Map<string, string>()

export function rememberReaction(uid: string, object: Record<string, unknown>) {
  if (object.tipo !== 'reacao') return
  const body = object.corpo as { alvo?: unknown; reacao?: unknown } | undefined
  if (body?.reacao !== 'curtir' && body?.reacao !== 'util') return
  if (typeof body.alvo !== 'string' || !OBJECT_ID.test(body.alvo) || typeof object.id !== 'string' || !OBJECT_ID.test(object.id)) return
  const key = uid + ':' + body.alvo
  receipts.delete(key)
  receipts.set(key, object.id)
  if (receipts.size > 20_000) receipts.delete(receipts.keys().next().value!)
}

export function receiptFor(uid: string, target: string) {
  return receipts.get(uid + ':' + target)
}

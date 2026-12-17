'use server'

import { credentialForRead } from '@/lib/person/signed-reads'
import { feedPath } from '@/lib/person/signable'
import { newestId } from '@/lib/domain/newest'
import { getNetwork } from '@/lib/get-network'

/**
 * The id of the newest item in the line (post or page update), so the "New posts" pill in the feed knows whether
 * something new arrived since the screen opened. Read only; without a relay, it returns null and the pill never appears.
 */
export async function timelineTopAction(signed = false): Promise<string | null> {
  try {
    const { cliente: client } = getNetwork()
    // An expired grant must not compare a public order to the personalized one.
    if (signed && !await credentialForRead('GET', feedPath(false))) return null
    return newestId((await client.feed(false)).itens)
  } catch {
    return null
  }
}

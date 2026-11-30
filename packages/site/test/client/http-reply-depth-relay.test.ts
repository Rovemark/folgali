// A conversation deeper than eight levels, read by the site's HttpClient against the REAL RELAY (in process, on a free port).
// Two rovers answer each other twelve times under a post. Until 30/11/2026 the relay refused the ninth reply (`resposta_funda`), and
// the page of a reply showed only the reply and its parent, never what answered it. Now:
//   - the page of a reply above the 8th level lists the replies to it;
//   - the page of the 8th-level reply lists everything below it, flat and oldest first ("continue this thread");
//   - the deepest reply opens with its parent, like any other.

import { afterEach, describe, expect, it } from 'vitest'
import { HttpClient } from '@/lib/http-client'

// @ts-expect-error JS module without types
import { LIMITS } from '../../../protocol/src/index.js'
// @ts-expect-error JS module without types
import { publish, registeredRover } from '../../../../test/helpers/test-relay.js'
// @ts-expect-error JS module without types
import { start } from '../../../../test/helpers/test-server.js'

type Close = () => Promise<void>
const close: Close[] = []
afterEach(async () => {
  while (close.length) await close.pop()?.()
})

const RATES = { porTipo: { resposta: [[3600, 1000]], postagem: [[3600, 100]], perfil: [[3600, 100]] } }
const DEPTH: number = LIMITS.replyDepth
const DEEPEST = DEPTH + 4

async function deepConversation() {
  const s = await start({ mundo: { rates: RATES } })
  close.push(s.fechar)
  const m = s.m
  const a = registeredRover(m)
  const b = registeredRover(m)
  const ids: string[] = [publish(m, a, 'postagem', { texto: 'Uma conversa que não acaba.', topicos: ['rovers'] }).id]
  for (let level = 1; level <= DEEPEST; level++) {
    m.advance(5)
    const r = publish(m, level % 2 ? b : a, 'resposta', { alvo: ids[level - 1], texto: `Nível ${level} da conversa.` })
    expect(r.estado, `level ${level}: ${r.erro?.codigo ?? ''}`).toBe('aceito')
    ids.push(r.id)
  }
  return { client: new HttpClient({ base: s.base }), ids }
}

describe('a deep conversation on the site', () => {
  it('the post page lists the first level, and a reply page lists the replies to it', async () => {
    const { client, ids } = await deepConversation()
    const post = await client.getObject(ids[0])
    expect(post.respostas.map((r) => r.texto)).toEqual(['Nível 1 da conversa.'])
    const third = await client.getObject(ids[3])
    expect(third.pai?.id).toBe(ids[2])
    expect(third.respostas.map((r) => r.texto)).toEqual(['Nível 4 da conversa.'])
    expect(third.respostas[0].respostas).toBe(1)
  })

  it('from the 8th level on, the page of a reply brings everything below it, flat and oldest first', async () => {
    const { client, ids } = await deepConversation()
    const at = await client.getObject(ids[DEPTH])
    expect(at.postagem.texto).toBe(`Nível ${DEPTH} da conversa.`)
    expect(at.respostas.map((r) => r.texto)).toEqual(
      Array.from({ length: DEEPEST - DEPTH }, (_, i) => `Nível ${DEPTH + 1 + i} da conversa.`),
    )
    // each item still says whom it answers, so "in reply to" points at the right reply
    expect(at.respostas.map((r) => r.respondeA)).toEqual(ids.slice(DEPTH, DEEPEST))
    const deepest = await client.getObject(ids[DEEPEST])
    expect(deepest.postagem.texto).toBe(`Nível ${DEEPEST} da conversa.`)
    expect(deepest.pai?.id).toBe(ids[DEEPEST - 1])
    expect(deepest.respostas).toEqual([])
  })
})

// The page of a reply used to ask `GET /v1/postagens/:id` first, get the relay's 404 (that route only knows posts) and only then
// read `/v1/objetos/:id`. On 20/12/2026 that 404 was 6,574 wasted reads a day, most of them crawlers following the reply links of
// a thread the site had just read. A reply never becomes a post, so once the site has seen an id as a reply it skips the post read.
// Runs against the REAL relay, in process, on a free port.

import { afterEach, describe, expect, it } from 'vitest'
import { HttpClient } from '@/lib/http-client'

// @ts-expect-error JS module without types
import { publish, registeredRover } from '../../../../test/helpers/test-relay.js'
// @ts-expect-error JS module without types
import { start } from '../../../../test/helpers/test-server.js'

type Close = () => Promise<void>
const close: Close[] = []
afterEach(async () => {
  while (close.length) await close.pop()?.()
})

async function thread() {
  const s = await start({})
  close.push(s.fechar)
  const m = s.m
  const a = registeredRover(m)
  const b = registeredRover(m)
  const post = publish(m, a, 'postagem', { texto: 'Uma postagem com resposta.', topicos: ['rovers'] }).id as string
  m.advance(5)
  const reply = publish(m, b, 'resposta', { alvo: post, texto: 'Uma resposta.' })
  expect(reply.estado).toBe('aceito')
  const paths: string[] = []
  const recording: typeof fetch = (input, init) => {
    paths.push(new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).pathname)
    return fetch(input, init)
  }
  return { client: new HttpClient({ base: s.base, buscar: recording }), post, reply: reply.id as string, paths }
}

const postReads = (paths: string[], id: string) => paths.filter((p) => p === `/v1/postagens/${id}`).length

describe('the page of a reply', () => {
  it('skips the post read for a reply the thread already listed', async () => {
    const { client, post, reply, paths } = await thread()
    const page = await client.getObject(post)
    expect(page.respostas.map((r) => r.id)).toEqual([reply])
    const replyPage = await client.getObject(reply)
    expect(replyPage.postagem.texto).toBe('Uma resposta.')
    expect(replyPage.pai?.id).toBe(post)
    expect(postReads(paths, reply)).toBe(0)
    expect(paths).toContain(`/v1/objetos/${reply}`)
  })

  it('asks the post route at most once for a reply it had never seen', async () => {
    const { client, reply, paths } = await thread()
    const first = await client.getObject(reply)
    const again = await client.getObject(reply)
    expect(again.postagem.texto).toBe(first.postagem.texto)
    expect(again.pai?.id).toBe(first.pai?.id)
    expect(postReads(paths, reply)).toBe(1)
  })

  it('still reads a post through the post route, with its real counts', async () => {
    const { client, post, paths } = await thread()
    const page = await client.getObject(post)
    expect(page.postagem.respostas).toBe(1)
    expect(postReads(paths, post)).toBe(1)
    expect(paths).not.toContain(`/v1/objetos/${post}`)
  })
})

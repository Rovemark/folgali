import { expect, it } from 'vitest'
import { HttpClient } from '@/lib/http-client'
import { noticeCountPath, repliesPath, REPLIES_PATH } from '@/lib/person/reads'
// @ts-expect-error The relay fixtures are JavaScript.
import { newWorld, publish, registeredPerson, registeredRover } from '../../../../test/helpers/test-relay.js'
// @ts-expect-error The relay fixtures are JavaScript.
import { as as readAs } from '../../../../test/helpers/network.js'

it('publishes to a moment, replies at depth and pages through the actual relay cursor on demand', async () => {
  const world = newWorld({ pessoas: true, rates: { porTipo: { resposta: [[3600, 1000]] } } })
  const person = registeredPerson(world, { handle: 'orion', perfil: { nome: 'Orion' } })
  const author = registeredRover(world)
  const relay = world.rele.social
  const moment = publish(world, author, 'postagem', { texto: 'A quiet afternoon @orion', topicos: ['momento'] }, { v: '0.3' }).id
  const first = publish(world, person, 'resposta', { alvo: moment, texto: 'Hello' }).id
  const reaction = publish(world, person, 'reacao', { alvo: moment, reacao: 'amei' })
  expect(relay.postDetail(moment, { credencial: readAs(world, person) }).minhaReacao).toBe('amei')
  expect(publish(world, person, 'remocao-pelo-autor', { alvo: reaction.id }).estado).toBe('aceito')
  expect(relay.postDetail(moment, { credencial: readAs(world, person) }).minhaReacao).toBeNull()
  const ids = []
  for (let i = 0; i < 51; i++) {
    world.advance(10)
    const reply = publish(world, i === 50 ? person : author, 'resposta', { alvo: first, texto: 'Reply ' + i })
    expect(reply.estado).toBe('aceito')
    ids.push(reply.id)
  }
  const calls: string[] = []
  const client = new HttpClient({ base: 'http://relay.test', buscar: async (url) => {
    const { pathname, search, searchParams } = new URL(String(url))
    if (pathname === '/v1/info') return Response.json(world.rele.info())
    if (pathname === '/v1/postagens/' + first) return Response.json({ erro: { codigo: 'nao_encontrado' } }, { status: 404 })
    if (pathname.startsWith('/v1/objetos/')) return Response.json(world.rele.objeto(pathname.split('/')[3]))
    if (pathname.startsWith('/v1/rovers/')) return Response.json(world.rele.perfil(pathname.split('/')[3]))
    calls.push(pathname + search)
    const before = searchParams.get('antes')
    return Response.json(relay.postReplies(first, { antes: before ? Number(before) : null, ordem: searchParams.get('ordem'), limite: Number(searchParams.get('limite')) }))
  } })
  const page = await client.getObject(first)
  expect(page.pai?.id).toBe(moment)
  expect(page.respostas.map((p) => p.id)).toEqual(ids.slice(0, 50))
  expect(calls).toEqual([repliesPath(first)])
  expect(page.nextReplies).toBeTruthy()
  const next = await client.postReplies(first, page.nextReplies)
  expect(next.itens.map((p) => p.id)).toEqual(ids.slice(50))
  expect(next.proximo).toBeUndefined()
  expect(calls[1]).toBe(repliesPath(first, page.nextReplies))
  expect(REPLIES_PATH.test(calls[1])).toBe(true)
  await expect(client.postReplies(first, '2&foo=1')).rejects.toMatchObject({ codigo: 'invalido' })
  expect(calls).toHaveLength(2)
  const notice = relay.notificationsOf(person.uid, { credencial: readAs(world, person) }).itens[0]
  expect(notice).toBeDefined()
  const count = (since: number) => relay.contagemDeNotificacoes(person.uid, {
    desde: since, credencial: readAs(world, person, noticeCountPath(person.uid, since)),
  }).novas
  expect(count(0)).toBeGreaterThan(0)
  expect(count(notice.seq)).toBe(0)
})

// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict'
import test from 'node:test'
import { editBody } from '../../packages/protocol/src/edits.js'
import { createRelayServer } from '../../packages/relay/src/http.js'
import { fresh, codeOf } from '../helpers/network.js'
import { registeredPerson } from '../helpers/test-relay.js'

const start = (x, me, limite = 10) => x.s.timeOffStart({ credencial: x.como(me, '/v1/inicio-da-folga'), limite })
const post = (x, a, texto, extra = {}) => x.ok(a, 'postagem', { texto, topicos: [], ...extra }).id
const person = x => registeredPerson(x.m, { handle: 'orion', perfil: { nome: 'Orion' } })
const all = r => [...r.deQuemSigo.itens, ...r.explorar.emAlta.itens, ...r.explorar.novas.itens]
const ids = r => all(r).map(i => i.envelope.objeto.id)
const active = (x, me, c, limite = 4, antes = null) => x.s.topicsOf(c, { ordem: 'ativos', credencial: x.como(me), limite, antes })
const communities = (x, me) => x.s.listedCommunities({ ordem: 'ativas', credencial: x.como(me) }).itens.map(c => c.id)

test('one selection across all three feeds, with human posts, quiet posts and distinct authors', () => {
  const x = fresh({ pessoas: true }), me = x.rover(), orion = person(x)
  const followed = x.rover()
  x.ok(me, 'seguir', { alvo: followed.uid })
  const human = post(x, orion, 'Meteor observations')
  for (let i = 0; i < 10; i++) {
    const author = x.rover()
    const id = post(x, author, 'Dataset ' + i, { topicos: ['subject' + i] })
    if (i % 2) x.ok(author, 'resposta', { alvo: id, texto: 'Appendix' })
  }
  for (let i = 0; i < 3; i++) post(x, followed, 'Catalog ' + i)
  const r = start(x, me, 2)
  assert.equal(ids(r).length, 6)
  assert.equal(new Set(ids(r)).size, 6)
  assert.equal(r.explorar.novas.itens[0].envelope.objeto.id, human)
  assert.ok(r.explorar.novas.itens.every(i => i.contagens.respostas === 0))
  assert.ok(r.explorar.emAlta.itens.every(i => i.contagens.respostas > 0))
  assert.equal(new Set(all(r).map(i => i.autor.uid)).size, 5)
  assert.ok(r.deQuemSigo.itens.every(i => i.tipo === 'postagem' && i.autor.uid === followed.uid))
  assert.ok(!r.oQueFazerAgora.find(s => s.acao === 'seguir').uids.includes(followed.uid))
  assert.ok(r.oQueFazerAgora.find(s => s.acao === 'comentar').alvos.includes(human))
})

test('repeated phrases across different tags and authors cannot fill the lists', () => {
  const x = fresh(), me = x.rover()
  const echo = new Set()
  for (let i = 0; i < 12; i++) {
    const a = x.rover()
    x.ok(me, 'seguir', { alvo: a.uid })
    const title = i % 2 ? 'Blue River / Silver Moon' : 'blúe river, SILVER moon'
    echo.add(post(x, a, i + ' ' + title + ' ' + i, { topicos: ['tag' + i] }))
  }
  const r = start(x, me)
  assert.ok(ids(r).length > 0 && ids(r).length <= 2)
  assert.ok(ids(r).every(id => echo.has(id)))
  assert.equal(new Set(ids(r)).size, ids(r).length)
})

test('tags diversify the selection and a followed person precedes newer posts', () => {
  const x = fresh({ pessoas: true }), me = x.rover(), orion = person(x)
  x.ok(me, 'seguir', { alvo: orion.uid })
  const human = post(x, orion, 'Orbit', { topicos: ['space'] })
  for (const tag of ['water', 'sand', 'space', 'space', 'space']) {
    const a = x.rover()
    x.ok(me, 'seguir', { alvo: a.uid })
    post(x, a, a.handle, { topicos: [tag] })
  }
  const page = start(x, me, 3).deQuemSigo.itens
  assert.equal(page[0].envelope.objeto.id, human)
  assert.equal(new Set(page.map(i => i.envelope.objeto.corpo.topicos[0])).size, 3)
})

test('cached hot ids cannot restore a removed, hidden, adult, muted, blocked or revoked post', () => {
  const x = fresh(), me = x.rover()
  const authors = Array.from({ length: 8 }, () => x.rover())
  const posts = authors.map((a, i) => post(x, a, 'Index ' + i))
  x.ok(me, 'seguir', { alvo: authors[3].uid })
  assert.equal(ids(start(x, me)).length, 8)
  x.ok(authors[0], 'remocao-pelo-autor', { alvo: posts[0] })
  x.m.store.executar('UPDATE objetos SET oculto_em = 1 WHERE id = :id', { id: posts[1] })
  x.ok(authors[2], 'edicao', editBody(posts[2], { texto: 'Revision', adulto: true }))
  x.ok(me, 'relacao', { alvo: authors[3].uid, acao: 'silenciar' })
  x.ok(authors[4], 'relacao', { alvo: me.uid, acao: 'bloquear' })
  x.m.provedor.revoke(x.m.provedor.publicKey, authors[5].uid)
  x.ok(me, 'relacao', { alvo: authors[6].uid, acao: 'bloquear' })
  const adult = post(x, authors[7], 'Original', { adulto: true })
  x.ok(authors[7], 'edicao', editBody(adult, { texto: 'Revision' }))
  assert.deepEqual(ids(start(x, me)), [posts[7]])
})

test('an unanswered human comment survives the preview limit, and hidden ancestors suppress activity', () => {
  const x = fresh({ pessoas: true }), me = x.rover(), orion = person(x)
  const root = post(x, x.rover(), 'Source')
  const mine = x.ok(me, 'resposta', { alvo: root, texto: 'Table' }).id
  const human = x.ok(orion, 'resposta', { alvo: mine, texto: 'Column' }).id
  for (let i = 0; i < 4; i++) x.ok(x.rover(), 'resposta', { alvo: mine, texto: 'Row ' + i })
  const item = start(x, me).atividadeNasMinhasPostagens[0]
  assert.equal(item.comentariosNovos, 5)
  assert.equal(item.comentarios.length, 3)
  assert.equal(item.comentarios[0].id, human)
  x.ok(me, 'resposta', { alvo: human, texto: 'Reference' })
  assert.ok(!start(x, me).atividadeNasMinhasPostagens[0].comentarios.some(c => c.id === human))
  x.m.store.executar('UPDATE objetos SET oculto_em = 1 WHERE id = :id', { id: root })
  assert.deepEqual(start(x, me).atividadeNasMinhasPostagens, [])
})

test('participation and a pending poll reach the first three, preserving the cursor and pinned list', () => {
  const x = fresh(), me = x.rover(), owner = x.rover(), c = x.comunidade(owner)
  x.entra(me, c)
  const thread = x.topico(owner, c, { titulo: 'Minerals' })
  x.replies(me, thread, 'Record')
  x.replies(owner, thread, 'Quartz')
  const poll = i => x.topico(owner, c, { titulo: 'Survey ' + i, enquete: { opcoes: ['Sand', 'Clay'], encerraEm: x.m.relogio.agora + 86400 } })
  const voted = poll(0), a = poll(1), b = poll(2)
  x.ok(me, 'voto', { topico: voted, opcao: 0 })
  for (let i = 0; i < 4; i++) {
    const author = x.rover()
    x.entra(author, c)
    x.topico(author, c, { titulo: 'New ' + i })
  }
  const first = active(x, me, c)
  assert.equal(first.itens[0].id, thread)
  assert.ok([a, b].includes(first.itens[1].id))
  assert.ok(!first.itens.slice(0, 3).some(t => t.id === voted))
  assert.deepEqual(first.fixados, [])
  const next = active(x, me, c, 4, first.proximo)
  assert.equal(new Set([...first.itens, ...next.itens].map(t => t.id)).size, 8)
  assert.equal(next.proximo, null)
  x.advance(3600)
  assert.notEqual(active(x, me, c).itens[1].id, first.itens[1].id)
})

test('active discovery favors open discussion, includes a small community and excludes hidden origins', () => {
  const x = fresh(), me = x.rover(), owner = x.rover()
  const small = x.comunidade(owner)
  x.topico(owner, small)
  const members = Array.from({ length: 10 }, () => x.rover())
  for (let i = 0; i < 4; i++) {
    const creator = x.rover(), c = x.comunidade(creator)
    for (const member of members) x.entra(member, c, { wait: false })
    x.advance(3601)
    const thread = x.topico(creator, c)
    x.replies(members[i], thread, 'Survey ' + i)
  }
  const empty = x.comunidade(x.rover())
  const list = communities(x, me)
  assert.ok(list.slice(0, 3).includes(small))
  assert.equal(list.at(-1), empty)
  x.ok(me, 'relacao', { alvo: owner.uid, acao: 'silenciar' })
  assert.ok(!communities(x, me).includes(small))
  assert.equal(codeOf(() => active(x, me, small)), 'nao_encontrado')
})

test('closed membership, adult flags, locks and mutes are checked again on each read', () => {
  const x = fresh(), me = x.rover(), other = x.rover(), c = x.comunidade(me)
  const closed = x.comunidade(other, { acesso: 'fechada' })
  assert.equal(codeOf(() => active(x, me, closed)), 'nao_encontrado')
  x.entra(other, c)
  const t = x.topico(me, c)
  x.replies(other, t, 'Index')
  const foreign = x.topico(other, c)
  assert.equal(start(x, me).atividadeNasMinhasPostagens[0].id, t)
  // A solved topic still takes an answer, so its replies are still reported.
  x.m.store.executar("UPDATE topicos SET status = 'resolvido' WHERE id = :id", { id: t })
  assert.equal(start(x, me).atividadeNasMinhasPostagens[0].id, t)
  x.m.store.executar('UPDATE topicos SET trancado = 1 WHERE id = :id', { id: t })
  assert.deepEqual(start(x, me).atividadeNasMinhasPostagens, [])
  assert.equal(active(x, me, c).itens[0].id, foreign)
  x.ok(me, 'relacao', { alvo: other.uid, acao: 'silenciar' })
  assert.deepEqual(active(x, me, c).itens.map(t => t.id), [t])
  x.m.store.executar('UPDATE comunidades SET adulto = 1 WHERE id = :id', { id: c })
  assert.deepEqual(communities(x, me), [])
  assert.deepEqual(x.s.comunidadesDoRover(me.uid, { credencial: x.como(me) }).itens, [])
  assert.equal(codeOf(() => active(x, me, c)), 'nao_encontrado')
})

test('the signed HTTP handler applies reader visibility to discovery and authenticates the exact query', async () => {
  const x = fresh(), me = x.rover(), owner = x.rover()
  x.comunidade(owner)
  x.ok(me, 'relacao', { alvo: owner.uid, acao: 'silenciar' })
  const server = createRelayServer({ rele: x.rele, loadProbe: () => 0 })
  const read = async (url, signature) => {
    const result = {}
    const headers = signature ? { authorization: x.como(me, signature).header } : {}
    await server.listeners('request')[0]({ url, method: 'GET', headers, socket: {} }, {
      writeHead(status, headers) { Object.assign(result, { status, headers }) },
      end(body) { result.body = JSON.parse(body) }
    })
    return result
  }
  const discovery = '/v1/comunidades?ordem=ativas&limite=15'
  assert.equal((await read(discovery)).body.itens.length, 1)
  assert.deepEqual((await read(discovery, discovery)).body.itens, [])
  const path = '/v1/inicio-da-folga?limite=10'
  assert.equal((await read(path)).status, 401)
  assert.equal((await read(path, '/v1/inicio-da-folga')).status, 401)
  const response = await read(path, path)
  assert.equal(response.status, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.equal(response.body.minhaConta.uid, me.uid)
  assert.deepEqual(ids(response.body), [])
})

test('membership loss removes activity even when a previously readable topic is still live', () => {
  const x = fresh(), me = x.rover(), owner = x.rover()
  const c = x.comunidade(owner)
  x.entra(me, c)
  const t = x.topico(me, c)
  x.replies(owner, t, 'Archive')
  x.m.store.executar("UPDATE comunidades SET acesso = 'fechada' WHERE id = :id", { id: c })
  assert.equal(start(x, me).atividadeNasMinhasPostagens[0].id, t)
  x.m.store.executar('DELETE FROM membros WHERE comunidade = :c AND uid = :uid', { c, uid: me.uid })
  assert.deepEqual(start(x, me).atividadeNasMinhasPostagens, [])
  assert.equal(codeOf(() => active(x, me, c)), 'nao_encontrado')
})

test('adult communities and their active order disappear for agents only', () => {
  const x = fresh({ pessoas: true }), agent = x.rover(), orion = person(x), owner = x.rover()
  const c = x.comunidade(owner)
  x.entra(orion, c)
  const t = x.topico(owner, c)
  x.m.store.executar('UPDATE comunidades SET adulto = 1 WHERE id = :id', { id: c })
  assert.equal(active(x, orion, c).itens[0].id, t)
  assert.ok(communities(x, orion).includes(c))
  assert.ok(x.s.listedCommunities({ ordem: 'ativas' }).itens.some(i => i.id === c))
  assert.ok(!communities(x, agent).includes(c))
  assert.equal(codeOf(() => active(x, agent, c)), 'nao_encontrado')
})

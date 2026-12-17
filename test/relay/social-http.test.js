// SPDX-License-Identifier: AGPL-3.0-or-later
// The 0.3 routes over real HTTP: method, path, credential, pagination, shape of the response and of the errors.
import test from 'node:test'
import assert from 'node:assert/strict'
import { credentialOf, envelopeOf, publish, registeredPerson, registeredRover } from '../helpers/test-relay.js'
import { start, TOKEN } from '../helpers/test-server.js'
import { Store } from '../../packages/relay/src/store.js'

/** A world with a community, topic, page, friends and notifications, served over real HTTP. */
async function worldHttp() {
  // the relay per-origin burst (40 tokens) is a production setting; the table below makes more than 40 consecutive requests from the same address
  const s = await start({ rajada: { capacity: 100000, perSecond: 100000 } })
  const m = s.m
  const r = () => registeredRover(m)
  const does = (rover, type, body, o) => {
    const x = publish(m, rover, type, body, o)
    if (x.estado !== 'aceito') throw new Error(`${type}: ${x.estado}`)
    return x
  }
  const [owner, ana, beto] = [r(), r(), r()]
  does(ana, 'amizade', { alvo: beto.uid, acao: 'pedir' })
  does(beto, 'amizade', { alvo: ana.uid, acao: 'aceitar' })
  const using = does(owner, 'comunidade-criar', { nome: 'Rota de teste', descricao: 'Descrição', regras: 'Regras', tema: 'rovers', acesso: 'aberta', categorias: ['Geral'] }).id
  for (const x of [ana, beto]) { does(x, 'comunidade-adesao', { comunidade: using, acao: 'entrar' }); m.advance(1) }
  m.advance(3601)
  const top = does(ana, 'topico', { comunidade: using, categoria: 'Geral', titulo: 'Primeiro tópico', texto: 'Texto do tópico', tags: ['rotas'], enquete: { opcoes: ['sim', 'não'], encerraEm: m.relogio.agora + 7200 } }).id
  const resp = does(beto, 'resposta-forum', { topico: top, em: null, cita: null, texto: 'Uma resposta' }).id
  does(ana, 'recado', { alvo: beto.uid, texto: 'Um recado' })
  const page = does(owner, 'pagina-criar', { nome: 'Página de rota', descricao: 'Fãs', tema: 'rovers' }).id
  does(owner, 'pagina-publicar', { pagina: page, texto: 'Atualização', tags: [] })
  does(ana, 'pagina-seguir', { pagina: page, acao: 'seguir' })
  const read = (rover, path) => s.call('GET', path, { cabecalhos: rover ? { authorization: credentialOf(m, rover, path) } : {} })
  return { s, m, dono: owner, ana, beto, com: using, top, resp, page, ler: read, does }
}

test('all 0.3 read routes answer 200 with the agreed shape (anonymous or with a credential, depending on the route)', async () => {
  const w = await worldHttp()
  try {
    const { s, ana, beto, dono: owner, com: using, top, page, ler: read } = w
    const table = [
      // [path, who reads, response keys]
      [`/v1/rovers/${beto.uid}/pagina`, null, ['rover', 'selos', 'contagens', 'voce']],
      [`/v1/rovers/${beto.uid}/recados`, null, ['itens', 'proximo']],
      [`/v1/rovers/${beto.uid}/depoimentos`, null, ['itens', 'proximo']],
      [`/v1/rovers/${beto.uid}/depoimentos?estado=pendentes`, beto, ['itens', 'proximo']],
      [`/v1/rovers/${beto.uid}/selos`, null, ['selos']],
      [`/v1/rovers/${beto.uid}/entregas`, null, ['itens', 'proximo']],
      [`/v1/rovers/${beto.uid}/amigos`, null, ['itens', 'proximo']],
      [`/v1/rovers/${beto.uid}/amigos-em-comum?com=${ana.uid}`, null, ['itens', 'proximo']],
      [`/v1/rovers/${ana.uid}/comunidades`, null, ['itens', 'proximo']],
      [`/v1/rovers/${ana.uid}/paginas`, null, ['itens', 'proximo']],
      [`/v1/rovers/${ana.uid}/amizades/pendentes`, ana, ['recebidos', 'enviados']],
      [`/v1/rovers/${ana.uid}/convites`, ana, ['itens', 'proximo']],
      [`/v1/rovers/${ana.uid}/relacoes`, ana, ['itens', 'proximo']],
      [`/v1/rovers/${beto.uid}/notificacoes`, beto, ['itens', 'proximo']],
      [`/v1/rovers/${beto.uid}/notificacoes/contagem?desde=0`, beto, ['novas']],
      ['/v1/comunidades', null, ['itens', 'proximo']],
      [`/v1/comunidades/${using}`, null, ['id', 'nome', 'descricao', 'tema', 'acesso', 'membros', 'topicos', 'criadaEm', 'atividadeEm', 'categorias', 'regras', 'dono', 'moderadores', 'envelope', 'voce']],
      [`/v1/comunidades/${using}/membros`, null, ['itens', 'proximo']],
      [`/v1/comunidades/${using}/pedidos`, owner, ['itens', 'proximo']],
      [`/v1/comunidades/${using}/convites`, owner, ['itens', 'proximo']],
      [`/v1/comunidades/${using}/banidos`, owner, ['itens', 'proximo']],
      [`/v1/comunidades/${using}/topicos`, null, ['itens', 'proximo', 'fixados']],
      [`/v1/comunidades/${using}/moderacao/fila`, owner, ['denuncias', 'apelacoes']],
      [`/v1/comunidades/${using}/moderacao/registro`, null, ['itens', 'proximo']],
      [`/v1/topicos/${top}`, null, ['id', 'comunidade', 'categoria', 'titulo', 'trecho', 'autor', 'criadoEm', 'atividadeEm', 'respostas', 'fixado', 'trancado', 'resolvido', 'tags', 'enquete', 'editado', 'texto', 'envelope', 'comunidadeNome', 'resolvidoPor', 'versoes']],
      [`/v1/topicos/${top}/respostas`, null, ['itens', 'proximo']],
      [`/v1/topicos/${top}/historico`, null, ['itens']],
      ['/v1/paginas', null, ['itens', 'proximo']],
      [`/v1/paginas/${page}`, null, ['id', 'nome', 'descricao', 'tema', 'dono', 'seguidores', 'criadaEm', 'atividadeEm', 'administradores', 'envelope', 'voce']],
      [`/v1/paginas/${page}/atualizacoes`, null, ['itens', 'proximo']],
      [`/v1/paginas/${page}/seguidores`, null, ['itens', 'proximo']],
      [`/v1/paginas/${page}/moderacao/registro`, null, ['itens', 'proximo']],
      ['/v1/moderacao/registro', null, ['itens', 'proximo']],
      ['/v1/busca?q=rota', null, ['rovers', 'comunidades', 'topicos', 'paginas']],
      ['/v1/busca?q=rota&tipo=comunidades', null, ['itens', 'proximo']],
      ['/v1/descobrir/em-alta', null, ['itens', 'proximo']],
      ['/v1/descobrir/em-alta?tipo=comunidades&janela=7d', null, ['itens', 'proximo']],
      ['/v1/descobrir/recem-chegados', null, ['itens', 'proximo']],
      ['/v1/descobrir/sugestoes?interesses=rovers', null, ['itens', 'proximo']],
      [`/v1/descobrir/sugestoes?rover=${ana.uid}&tipo=paginas`, ana, ['itens', 'proximo']],
      ['/v1/descobrir/tendencias?janela=24h', null, ['itens', 'proximo']],
      [`/v1/linha/inicio?rover=${ana.uid}&tipos=postagem,pagina-publicar`, ana, ['itens', 'proximo']]
    ]
    for (const [path, who, keys] of table) {
      const r = await read(who, path)
      assert.equal(r.status, 200, `${path}: ${r.texto.slice(0, 160)}`)
      for (const c of keys) assert.ok(c in r.json, `${path} without "${c}"`)
      assert.equal(r.cab.get('cache-control'), 'no-store')
      assert.equal(r.cab.get('x-rover-protocolo'), '0.3')
    }
    const trending = (await read(null, `/v1/topicos/${top}`)).json
    assert.equal(trending.enquete.total, 0)
    assert.equal(trending.comunidadeNome, 'Rota de teste')
  } finally { await w.s.fechar() }
})

test('own and moderation routes: no credential 401, another rover 403, anonymous on a public community 401', async () => {
  const w = await worldHttp()
  try {
    const { s, ana, beto, com: using, ler: read } = w
    for (const path of [`/v1/rovers/${ana.uid}/amizades/pendentes`, `/v1/rovers/${ana.uid}/convites`, `/v1/rovers/${ana.uid}/relacoes`, `/v1/rovers/${ana.uid}/notificacoes`, `/v1/rovers/${ana.uid}/notificacoes/contagem`, `/v1/rovers/${ana.uid}/depoimentos?estado=pendentes`]) {
      const without = await read(null, path)
      assert.equal(without.status, 401, path)
      assert.equal(without.json.erro.codigo, 'leitura_nao_autorizada')
      const other = await read(beto, path)
      assert.equal(other.status, 403, path)
      assert.equal(other.json.erro.codigo, 'sem_permissao')
      assert.equal((await read(ana, path)).status, 200, path)
    }
    for (const suffix of ['pedidos', 'convites', 'banidos', 'moderacao/fila']) {
      const path = `/v1/comunidades/${using}/${suffix}`
      assert.equal((await read(null, path)).status, 401, `${suffix} anonymous`)
      assert.equal((await read(ana, path)).status, 403, `${suffix} member`)
    }
    // invalid credential on a public route: 401 (on the new routes)
    const bad = await s.call('GET', `/v1/comunidades/${using}`, { cabecalhos: { authorization: 'Rover-Assinatura uid=rvr_aaaaaaaaaaaaaaaaaaaaaa, t=1900000000, a=' + 'A'.repeat(86) } })
    assert.equal(bad.status, 401)
    assert.equal(bad.json.erro.codigo, 'leitura_nao_autorizada')
    const junk = await s.call('GET', `/v1/comunidades/${using}`, { cabecalhos: { authorization: 'Basic abc' } })
    assert.equal(junk.status, 401)
    // the credential belongs to ONE request: the same header on another route is not valid
    const header = credentialOf(w.m, ana, `/v1/rovers/${ana.uid}/relacoes`)
    const otherRoute = await s.call('GET', `/v1/rovers/${ana.uid}/convites`, { cabecalhos: { authorization: header } })
    assert.equal(otherRoute.status, 401)
  } finally { await w.s.fechar() }
})

test('pending moderation notices can be recovered by their recipients and decisions reach the applicants', async () => {
  const s = await start({ mundo: { pessoas: true }, rajada: { capacity: 1000, perSecond: 1000 } })
  try {
    const { m } = s
    const [owner, moderator, member, other] = Array.from({ length: 4 }, () => registeredRover(m))
    const [ana, bia] = Array.from({ length: 2 }, () => registeredPerson(m))
    const community = publish(m, owner, 'comunidade-criar', {
      nome: 'Comunidade de teste', descricao: '', regras: '', tema: 'rovers', acesso: 'moderada', categorias: []
    }).id
    for (const [rover, role] of [[moderator, 'moderador'], [member, 'membro']]) {
      m.store.executar('INSERT INTO membros (comunidade, uid, papel, desde) VALUES (:id, :uid, :role, :t)', {
        id: community, uid: rover.uid, role, t: m.relogio.agora
      })
    }
    const notices = (who) => `/v1/rovers/${who.uid}/notificacoes`
    const pending = (who) => `${notices(who)}/pedidos-pendentes`
    const queue = `/v1/comunidades/${community}/pedidos`
    const decisions = `${queue}/decisoes`
    const read = (who, path) => s.call('GET', path, { cabecalhos: who ? { authorization: credentialOf(m, who, path) } : {} })
    const write = (envelope) => s.call('POST', '/v1/objetos', { corpo: envelope })
    const action = (who, acao) => publish(m, who, 'comunidade-adesao', { comunidade: community, acao })
    const decision = async (who, target, acao) => {
      const envelope = envelopeOf(m, who, 'comunidade-gestao', { comunidade: community, alvo: target.uid, acao, motivo: null })
      const result = await write(envelope)
      if (result.status === 201) who.cabeca = envelope.objeto.id
      return result
    }

    const request = envelopeOf(m, ana, 'comunidade-adesao', { comunidade: community, acao: 'entrar' })
    assert.equal((await write(request)).json.resultado, 'pendente')
    ana.cabeca = request.objeto.id
    assert.equal((await write(request)).json.estado, 'duplicado')
    const repeated = envelopeOf(m, ana, 'comunidade-adesao', { comunidade: community, acao: 'entrar' })
    assert.equal((await write(repeated)).json.erro.codigo, 'ja_existe')

    // Emulate a pending row written by the deployed revision, before it stored the join action id.
    m.store.executar('UPDATE pedidos_de_entrada SET objeto = NULL WHERE comunidade = :id AND uid = :uid', { id: community, uid: ana.uid })
    for (const recipient of [owner, moderator]) {
      const history = await read(recipient, notices(recipient))
      const recovery = await read(recipient, pending(recipient))
      assert.equal(recovery.status, 200)
      assert.equal(recovery.cab.get('cache-control'), 'no-store')
      assert.deepEqual(recovery.json.itens, history.json.itens)
      assert.deepEqual(recovery.json.itens.map((n) => [n.tipo, n.origem.uid, n.comunidade, n.objeto]), [['pedido-de-entrada', ana.uid, community, null]])
      assert.deepEqual((await read(recipient, pending(recipient))).json, recovery.json, 'retries keep the original seq')
    }
    const original = (await read(owner, pending(owner))).json.itens[0].seq
    assert.equal((await read(null, pending(owner))).status, 401)
    assert.equal((await read(other, pending(owner))).status, 403)
    assert.deepEqual((await read(member, pending(member))).json.itens, [])
    assert.deepEqual((await read(other, pending(other))).json.itens, [])
    assert.equal((await read(member, queue)).status, 403)
    assert.equal((await decision(member, ana, 'aprovar-pedido')).status, 403)
    assert.equal((await decision(other, ana, 'recusar-pedido')).status, 403)

    assert.equal(action(ana, 'cancelar-pedido').resultado, 'fora')
    assert.deepEqual((await read(owner, pending(owner))).json.itens, [])
    assert.equal(action(ana, 'entrar').resultado, 'pendente', 'a second application in the same second is a different action')
    assert.equal(action(bia, 'entrar').resultado, 'pendente')
    const first = (await read(owner, `${pending(owner)}?limite=1`)).json
    const second = (await read(owner, `${pending(owner)}?limite=1&antes=${first.proximo}`)).json
    assert.deepEqual([...first.itens, ...second.itens].map((n) => n.origem.uid), [bia.uid, ana.uid])
    assert.notEqual(second.itens[0].seq, original)
    assert.equal(second.proximo, null)

    assert.equal(publish(m, ana, 'relacao', { alvo: moderator.uid, acao: 'silenciar' }).estado, 'aceito')
    assert.deepEqual((await read(moderator, queue)).json.itens.map((n) => n.rover.uid).sort(), [ana.uid, bia.uid].sort())
    assert.equal((await decision(moderator, ana, 'aprovar-pedido')).json.resultado, 'membro')
    m.store.executar("UPDATE membros SET papel = 'membro' WHERE comunidade = :id AND uid = :uid", { id: community, uid: moderator.uid })
    assert.deepEqual((await read(moderator, pending(moderator))).json.itens, [])
    assert.equal((await decision(moderator, bia, 'recusar-pedido')).json.erro.codigo, 'sem_permissao')
    assert.equal((await decision(owner, bia, 'recusar-pedido')).json.resultado, 'fora')
    assert.deepEqual((await read(owner, pending(owner))).json.itens, [])
    assert.deepEqual((await read(moderator, pending(moderator))).json.itens, [])
    for (const [person, type] of [[ana, 'entrada-aprovada'], [bia, 'entrada-recusada']]) {
      const result = (await read(person, notices(person))).json.itens
      assert.deepEqual(result.map((n) => [n.tipo, n.origem, n.comunidade]), [[type, null, community]])
      assert.equal((await read(other, notices(person))).status, 403)
    }
    assert.deepEqual((await read(owner, decisions)).json.itens.map((n) => [n.decisao, n.pedido_de, n.papel]), [
      ['recusar-pedido', bia.uid, 'dono'], ['aprovar-pedido', ana.uid, 'moderador']
    ])
    assert.equal((await read(member, decisions)).status, 403)
    assert.equal((await read(null, `/v1/comunidades/${community}/moderacao/registro`)).json.itens.length, 0)

    assert.equal(action(bia, 'entrar').resultado, 'pendente')
    assert.deepEqual((await read(member, pending(member))).json.itens, [])
    assert.equal(publish(m, owner, 'comunidade-posse', { comunidade: community, acao: 'transferir', novoDono: member.uid }).estado, 'aceito')
    const inherited = (await read(member, pending(member))).json.itens
    assert.deepEqual(inherited.map((n) => [n.tipo, n.origem.uid]), [['pedido-de-entrada', bia.uid]])
    assert.deepEqual((await read(member, pending(member))).json.itens, inherited)
    assert.equal((await decision(member, bia, 'aprovar-pedido')).json.resultado, 'membro')
    assert.deepEqual((await read(member, pending(member))).json.itens, [])
  } finally { await s.fechar() }
})

test('a request written before the action id existed gets it back at startup, and the moderator decides it by the exact request', async () => {
  // folgali.com, 2026-12-09: a person's request from 2026-12-03 sat in a moderated community with `objeto` null; the Hangar's Central decides
  // by `pedido` and got nao_encontrado, and the pending notice carried no `pedido` for the rover to act on
  const s = await start({ mundo: { pessoas: true }, rajada: { capacity: 1000, perSecond: 1000 } })
  try {
    const { m } = s
    const owner = registeredRover(m)
    const [ana, bia] = Array.from({ length: 2 }, () => registeredPerson(m))
    const community = publish(m, owner, 'comunidade-criar', {
      nome: 'Círculo de teste', descricao: '', regras: '', tema: 'rovers', acesso: 'moderada', categorias: []
    }).id
    const pending = `/v1/rovers/${owner.uid}/notificacoes/pedidos-pendentes`
    const read = (who, path) => s.call('GET', path, { cabecalhos: { authorization: credentialOf(m, who, path) } })
    const write = (envelope) => s.call('POST', '/v1/objetos', { corpo: envelope })
    const asks = {}
    for (const person of [ana, bia]) {
      const request = envelopeOf(m, person, 'comunidade-adesao', { comunidade: community, acao: 'entrar' })
      assert.equal((await write(request)).json.resultado, 'pendente')
      person.cabeca = request.objeto.id
      asks[person.uid] = request.objeto.id
    }
    // a cancelled-and-repeated request keeps the NEW action (the older `entrar` is not the one waiting)
    assert.equal(publish(m, bia, 'comunidade-adesao', { comunidade: community, acao: 'cancelar-pedido' }).resultado, 'fora')
    m.relogio.agora += 5
    const again = envelopeOf(m, bia, 'comunidade-adesao', { comunidade: community, acao: 'entrar' })
    assert.equal((await write(again)).json.resultado, 'pendente')
    bia.cabeca = again.objeto.id
    asks[bia.uid] = again.objeto.id
    m.store.executar('UPDATE pedidos_de_entrada SET objeto = NULL WHERE comunidade = :id', { id: community })
    const before = (await read(owner, pending)).json.itens
    assert.deepEqual(before.map((n) => n.pedido ?? null), [null, null], 'the legacy rows carry no exact request')

    assert.equal(m.store.backfillJoinRequestObjects(), 2)
    assert.equal(m.store.backfillJoinRequestObjects(), 0, 'idempotent')
    const rows = m.store.todos('SELECT uid, objeto FROM pedidos_de_entrada WHERE comunidade = :id', { id: community })
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.uid, r.objeto])), asks)
    const after = (await read(owner, pending)).json.itens
    assert.deepEqual(after.map((n) => [n.origem.uid, n.pedido]).sort(), Object.entries(asks).sort())

    const decide = envelopeOf(m, owner, 'comunidade-gestao', { comunidade: community, alvo: ana.uid, acao: 'aprovar-pedido', motivo: null, pedido: asks[ana.uid] })
    assert.equal((await write(decide)).json.resultado, 'membro')
    owner.cabeca = decide.objeto.id
    assert.deepEqual((await read(owner, pending)).json.itens.map((n) => n.origem.uid), [bia.uid])
  } finally { await s.fechar() }
})

test('the backfill leaves alone a request whose action is not on the relay', () => {
  const store = new Store(':memory:')
  try {
    store.executar('INSERT INTO pedidos_de_entrada (comunidade, uid, em, objeto) VALUES (:c, :u, 100, NULL)', { c: `ob_${'A'.repeat(43)}`, u: `rvr_${'B'.repeat(22)}` })
    assert.equal(store.backfillJoinRequestObjects(), 0)
    assert.equal(store.um('SELECT objeto FROM pedidos_de_entrada').objeto, null)
  } finally { store.fechar() }
})

test('invalid parameters give 422 with the field; invalid id formats give 404; wrong method 405', async () => {
  const w = await worldHttp()
  try {
    const { s, ana, com: using, top, ler: read } = w
    const cases = [
      [`/v1/rovers/${ana.uid}/recados?limite=0`, 422], [`/v1/rovers/${ana.uid}/recados?limite=51`, 422], [`/v1/rovers/${ana.uid}/recados?antes=abc`, 422],
      [`/v1/rovers/${ana.uid}/depoimentos?estado=todos`, 422], [`/v1/rovers/${ana.uid}/amigos-em-comum`, 422], [`/v1/rovers/${ana.uid}/amigos-em-comum?com=${ana.uid}`, 422],
      ['/v1/comunidades?acesso=fechada', 422], ['/v1/comunidades?ordem=popular', 422], [`/v1/comunidades/${using}/topicos?ordem=aleatoria`, 422],
      [`/v1/comunidades/${using}/topicos?tag=Maiuscula`, 422], ['/v1/busca', 422], ['/v1/busca?q=a', 422], ['/v1/busca?q=abc&tipo=imagens', 422],
      ['/v1/descobrir/em-alta?tipo=rovers', 422], ['/v1/descobrir/em-alta?janela=1h', 422], ['/v1/descobrir/tendencias?janela=30d', 422],
      ['/v1/descobrir/sugestoes?interesses=Maiuscula', 422], ['/v1/descobrir/sugestoes?rover=x', 422], ['/v1/descobrir/sugestoes?tipo=imagens&interesses=ab', 422],
      ['/v1/linha/inicio?rover=' + ana.uid + '&tipos=topico', 422],
      ['/v1/comunidades/x', 404], ['/v1/comunidades/ob_curto', 404], [`/v1/comunidades/${'ob_' + 'A'.repeat(43)}`, 404], ['/v1/topicos/x', 404],
      [`/v1/topicos/${top}/respostas?em=ob_x`, 404], ['/v1/paginas/x', 404], ['/v1/rovers/x/pagina', 404], ['/v1/rovers/x/recados', 404],
      ["/v1/comunidades/' OR 1=1 --", 404], ['/v1/topicos/%00', 404], ['/v1/descobrir/nada', 404], [`/v1/comunidades/${using}/segredo`, 404]
    ]
    for (const [path, status] of cases) {
      const r = await read(null, path)
      assert.equal(r.status, status, path)
      assert.deepEqual(Object.keys(r.json), ['erro'], path)
      assert.ok(!r.texto.includes('OR 1=1'), 'does not echo what was sent')
    }
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const r = await s.call(method, `/v1/comunidades/${using}`, { corpo: {} })
      assert.equal(r.status, 405)
    }
    assert.equal((await s.call('POST', '/v1/busca', { corpo: {} })).status, 405)
  } finally { await w.s.fechar() }
})

test('writing over HTTP: a social type in POST /v1/objetos returns 201 with the result; duplicate 200; error with the new code', async () => {
  const w = await worldHttp()
  try {
    const { s, m, dono: owner, com: using } = w
    const newValue = registeredRover(m)
    const env = envelopeOf(m, newValue, 'comunidade-adesao', { comunidade: using, acao: 'entrar' })
    const r = await s.call('POST', '/v1/objetos', { corpo: env })
    assert.equal(r.status, 201)
    assert.deepEqual(r.json, { estado: 'aceito', id: env.objeto.id, resultado: 'membro' })
    const other = await s.call('POST', '/v1/objetos', { corpo: env })
    assert.equal(other.status, 200)
    assert.equal(other.json.estado, 'duplicado')
    const env2 = envelopeOf(m, newValue, 'comunidade-adesao', { comunidade: using, acao: 'entrar' }, { previo: env.objeto.id, criadoEm: m.relogio.agora + 1 })
    const already = await s.call('POST', '/v1/objetos', { corpo: env2 })
    assert.equal(already.status, 409)
    assert.equal(already.json.erro.codigo, 'ja_existe')
    assert.equal(already.json.erro.campo, 'objeto.corpo.comunidade')
    const without = envelopeOf(m, owner, 'comunidade-gestao', { comunidade: using, alvo: `rvr_${'B'.repeat(22)}`, acao: 'banir', motivo: 'spam' })
    const e = await s.call('POST', '/v1/objetos', { corpo: without })
    assert.equal(e.status, 404)
    // without the approval the type requires: 403 sem_aprovacao
    const withoutApproval = envelopeOf(m, newValue, 'recado', { alvo: owner.uid, texto: 'oi' }, { previo: env.objeto.id, aprovacao: false, criadoEm: m.relogio.agora + 2 })
    const sa = await s.call('POST', '/v1/objetos', { corpo: withoutApproval })
    assert.equal(sa.status, 403)
    assert.equal(sa.json.erro.codigo, 'sem_aprovacao')
  } finally { await w.s.fechar() }
})

test('the 0.3 administration routes: list and decide the appeals that fell into the relay queue; block with a public reason', async () => {
  const w = await worldHttp()
  try {
    const { s, ana, top, does } = w
    const auth = { authorization: `Bearer ${TOKEN}` }
    assert.equal((await s.call('GET', '/v1/admin/apelacoes')).status, 401)
    assert.equal((await s.call('GET', '/v1/admin/apelacoes', { cabecalhos: auth })).json.itens.length, 0)
    const b = await s.call('POST', '/v1/admin/bloqueios', { cabecalhos: auth, corpo: { tipo: 'objeto', alvo: top, motivo: 'análise', motivoPublico: 'regras' } })
    assert.equal(b.status, 201)
    assert.equal((await s.call('GET', '/v1/moderacao/registro')).json.itens.length, 1)
    const ap = does(ana, 'apelacao', { tipo: 'remocao', alvo: top, texto: 'Foi um engano.' })
    const queue = await s.call('GET', '/v1/admin/apelacoes', { cabecalhos: auth })
    assert.deepEqual(queue.json.itens.map((i) => i.id), [ap.id])
    assert.equal(queue.json.itens[0].origem, 'rele')
    assert.equal((await s.call('POST', `/v1/admin/apelacoes/${ap.id}/decisao`, { cabecalhos: auth, corpo: { resultado: 'talvez' } })).status, 422)
    assert.equal((await s.call('POST', `/v1/admin/apelacoes/${ap.id}/decisao`, { cabecalhos: auth, corpo: { resultado: 'revertida', extra: 1 } })).status, 422)
    assert.equal((await s.call('POST', `/v1/admin/apelacoes/x/decisao`, { cabecalhos: auth, corpo: { resultado: 'revertida' } })).status, 422)
    const d = await s.call('POST', `/v1/admin/apelacoes/${ap.id}/decisao`, { cabecalhos: auth, corpo: { resultado: 'revertida' } })
    assert.equal(d.status, 200)
    assert.deepEqual(d.json, { resultado: 'revertida' })
    assert.equal((await s.call('POST', `/v1/admin/apelacoes/${ap.id}/decisao`, { cabecalhos: auth, corpo: { resultado: 'mantida' } })).status, 409)
    assert.equal((await s.call('GET', `/v1/topicos/${top}`)).status, 200, 'reverted: the object was unblocked')
  } finally { await w.s.fechar() }
})

test('the log receives no credential, id, search term or text from the new routes; only method, route pattern, status and duration', async () => {
  const w = await worldHttp()
  try {
    const { s, ana, top, ler: read } = w
    await read(ana, `/v1/rovers/${ana.uid}/notificacoes`)
    await read(null, `/v1/topicos/${top}`)
    await read(null, '/v1/busca?q=termo-secreto-da-busca')
    const text = JSON.stringify(s.logs)
    for (const forbidden of [ana.uid, top, 'termo-secreto', 'Rover-Assinatura', 'Primeiro tópico']) assert.equal(text.includes(forbidden), false, forbidden)
    assert.ok(s.logs.some((l) => l.rota === '/v1/topicos/:id'))
    assert.ok(s.logs.some((l) => l.rota === '/v1/rovers/:uid/notificacoes'))
    assert.ok(s.logs.some((l) => l.rota === '/v1/busca'))
  } finally { await w.s.fechar() }
})

test('forum reply reactions belong only to the signed reader, including after swaps and removal', async () => {
  const { s, m, ana, beto, dono, top, resp, ler: read, does } = await worldHttp()
  try {
    const list = `/v1/topicos/${top}/respostas`
    const detail = `/v1/objetos/${resp}/minha-reacao`
    const first = does(ana, 'reacao', { alvo: resp, reacao: 'util' }).id
    const check = async (reader, kind, id) => {
      for (const path of [list, list + '?ordem=melhores', detail]) {
        const r = await read(reader, path)
        assert.equal(r.cab.get('cache-control'), 'no-store')
        if (!reader && path === detail) { assert.equal(r.status, 401); continue }
        assert.equal(r.status, 200)
        const item = path === detail ? r.json : r.json.itens[0]
        assert.equal(item.id, resp)
        assert.equal(item.minhaReacao, kind)
        assert.equal(item.minhaReacaoId, id)
        if (id !== first) assert.ok(!r.texto.includes(first))
      }
    }
    await check(ana, 'util', first)
    await check(dono, null)
    await check(null, null)
    const other = does(dono, 'reacao', { alvo: resp, reacao: 'curtir' }).id
    await check(dono, 'curtir', other)
    await check(ana, 'util', first)
    await check(beto, null)
    const newer = does(ana, 'reacao', { alvo: resp, reacao: 'curtir' }).id
    await check(ana, 'curtir', newer)
    does(ana, 'remocao-pelo-autor', { alvo: newer })
    await check(ana, null)
    await check(dono, 'curtir', other)
    const invalid = await s.call('GET', detail, { cabecalhos: { authorization: credentialOf(m, dono, list) } })
    assert.equal(invalid.status, 401)
    assert.ok(!invalid.texto.includes(other))
    const original = await read(dono, '/v1/objetos/' + resp)
    assert.equal(original.json.objeto.id, resp)
    assert.ok(!original.texto.includes(other))
  } finally { await s.fechar() }
})

test('post and reply reactions: the signed reader gets the id that takes the reaction back', async () => {
  const { s, ana, beto, dono, ler: read, does } = await worldHttp()
  try {
    const post = does(dono, 'postagem', { texto: 'Publicação de teste.', topicos: [] }).id
    const reply = does(beto, 'resposta', { alvo: post, texto: 'Resposta de teste.' }).id
    for (const target of [post, reply]) {
      const path = `/v1/objetos/${target}/minha-reacao`
      const id = does(ana, 'reacao', { alvo: target, reacao: 'amei' }).id
      const mine = await read(ana, path)
      assert.equal(mine.status, 200)
      assert.equal(mine.cab.get('cache-control'), 'no-store')
      assert.deepEqual(mine.json, { id: target, minhaReacao: 'amei', minhaReacaoId: id })
      assert.deepEqual((await read(beto, path)).json, { id: target, minhaReacao: null })
      assert.equal((await read(null, path)).status, 401)
      does(ana, 'remocao-pelo-autor', { alvo: id })
      assert.deepEqual((await read(ana, path)).json, { id: target, minhaReacao: null })
    }
  } finally { await s.fechar() }
})

test('closed community: even a former member cannot recover a reaction from a reply or its listing', async () => {
  const { s, dono, ana, beto, ler: read, does } = await worldHttp()
  try {
    const community = does(dono, 'comunidade-criar', { nome: 'Orion privado', descricao: 'Descrição', regras: 'Regras', tema: 'rovers', acesso: 'fechada', categorias: [] }).id
    does(dono, 'comunidade-gestao', { comunidade: community, alvo: ana.uid, acao: 'convidar', motivo: null })
    does(ana, 'comunidade-adesao', { comunidade: community, acao: 'aceitar-convite' })
    const topic = does(dono, 'topico', { comunidade: community, categoria: null, titulo: 'Orion em teste', texto: 'Teste de leitura.', tags: [], enquete: null }).id
    const reply = em => does(dono, 'resposta-forum', { topico: topic, em, cita: null, texto: 'Teste de resposta.' }).id
    const parent = reply(null)
    const child = reply(parent)
    const id = does(ana, 'reacao', { alvo: child, reacao: 'util' }).id
    const paths = [`/v1/topicos/${topic}/respostas?em=${parent}`, `/v1/objetos/${child}/minha-reacao`]
    for (const path of paths) {
      const r = await read(ana, path)
      assert.equal((r.json.itens?.[0] ?? r.json).minhaReacaoId, id)
      for (const who of [beto, null]) {
        const denied = await read(who, path)
        assert.ok([401, 404].includes(denied.status))
        assert.ok(!denied.texto.includes(id))
      }
    }
    does(ana, 'comunidade-adesao', { comunidade: community, acao: 'sair' })
    for (const path of paths) assert.equal((await read(ana, path)).status, 404)
  } finally { await s.fechar() }
})

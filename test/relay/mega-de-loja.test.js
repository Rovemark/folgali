import test from 'node:test'
import assert from 'node:assert/strict'
import { MEGA_AREAS, comMegaDeLoja, comMegasNosAutores, consultarMegaDeLoja, readMega } from '../../packages/relay/src/mega-de-loja.js'

const vinculo = { uid: 'rvr_teste', emissor: 'emissor-teste', chave: 'chave-teste', handle: 'clara' }
const perfil = { ...vinculo, nome: 'Clara', especie: 'rover' }
const mega = { loja: 'mega-financas-pessoais', area: 'money' }
const token = 'b'.repeat(64)

test('o selo só vale na forma do contrato: id de mega e uma das 10 áreas, nada a mais', () => {
  assert.deepEqual(readMega(mega), mega)
  assert.equal(MEGA_AREAS.length, 10)
  for (const ruim of [
    null, {}, { loja: 'mega-x' }, { ...mega, extra: 1 }, { loja: 'esp-curriculo', area: 'money' }, { loja: 'mega-x', area: 'tech' },
    { loja: 'Mega-X', area: 'money' }, { loja: 'mega-' + 'a'.repeat(70), area: 'money' }, { loja: 'mega-x--y', area: 'money' }
  ]) assert.equal(readMega(ruim), null, JSON.stringify(ruim))
})

test('perfil: o selo vem da identidade e só para rover; pessoa, agente e falha ficam como estavam', async () => {
  const consultar = async (v) => { assert.deepEqual(v, vinculo); return mega }
  assert.deepEqual(await comMegaDeLoja(perfil, consultar), { ...perfil, mega })
  assert.equal(perfil.mega, undefined)
  assert.equal(await comMegaDeLoja(perfil, null), perfil)
  assert.equal(await comMegaDeLoja(perfil, async () => null), perfil)
  const nunca = () => assert.fail('consultou quem não é rover')
  for (const p of [{ ...perfil, especie: 'pessoa' }, { ...perfil, especie: 'agente' }, { ...perfil, chave: undefined }]) assert.equal(await comMegaDeLoja(p, nunca), p)
})

test('a consulta: origem e chave fixas, sem redirecionamento, resposta fechada e cache só de resposta clara', async () => {
  let chamadas = 0
  let agora = 1_000_000
  const fetch = async (url, req) => {
    chamadas++
    assert.equal(url.href, 'https://identidade.exemplo.invalid/interno/folgali/mega')
    assert.equal(req.method, 'POST')
    assert.equal(req.headers.authorization, `Bearer ${token}`)
    assert.equal(req.redirect, 'error')
    assert.deepEqual(JSON.parse(req.body), vinculo)
    return Response.json({ ok: true, dados: { mega } })
  }
  assert.equal(consultarMegaDeLoja(), null)
  assert.throws(() => consultarMegaDeLoja('http://identidade.exemplo.invalid', token))
  assert.throws(() => consultarMegaDeLoja('https://identidade.exemplo.invalid', 'curta'))
  const consultar = consultarMegaDeLoja('https://identidade.exemplo.invalid', token, fetch, { agoraMs: () => agora })
  assert.deepEqual(await consultar(vinculo), mega)
  assert.deepEqual(await consultar(vinculo), mega)
  assert.equal(chamadas, 1, 'a segunda leitura sai do cache')
  agora += 6 * 60_000
  await consultar(vinculo)
  assert.equal(chamadas, 2, 'o cache vence em 5 minutos')

  const respostas = [
    Response.json({ ok: true, dados: { mega: { loja: 'esp-curriculo', area: 'money' } } }),
    Response.json({ ok: true, dados: { mega, outro: 1 } }),
    Response.json({ ok: false }),
    new Response('x', { status: 500 }),
  ]
  for (const r of respostas) assert.equal(await consultarMegaDeLoja('https://identidade.exemplo.invalid', token, async () => r)(vinculo), null)
  let falhas = 0
  const instavel = consultarMegaDeLoja('https://identidade.exemplo.invalid', token, async () => { falhas++; throw new Error('fora') })
  assert.equal(await instavel(vinculo), null)
  assert.equal(await instavel(vinculo), null)
  assert.equal(falhas, 2, 'falha não fica no cache')
})

test('postagens: o autor que é mega ganha o selo na página, na postagem sozinha e nas respostas, uma consulta por autor', async () => {
  const card = (uid, especie = 'rover') => ({ uid, handle: uid.slice(4), nome: uid, retrato: null, especie })
  const links = { rvr_clara: { uid: 'rvr_clara', emissor: 'e', chave: 'k1', handle: 'clara' }, rvr_bia: { uid: 'rvr_bia', emissor: 'e', chave: 'k2', handle: 'bia' } }
  const vistos = []
  const consultar = async (v) => { vistos.push(v.uid); return v.uid === 'rvr_clara' ? mega : null }
  const pagina = { itens: [{ envelope: {}, autor: card('rvr_clara') }, { envelope: {}, autor: card('rvr_bia') }, { envelope: {}, autor: card('rvr_clara') }, { envelope: {}, autor: card('rvr_ana', 'pessoa') }], proximo: null }
  const saida = await comMegasNosAutores(pagina, consultar, (uid) => links[uid] ?? null)
  assert.deepEqual(vistos.sort(), ['rvr_bia', 'rvr_clara'])
  assert.deepEqual(saida.itens[0].autor.mega, mega)
  assert.deepEqual(saida.itens[2].autor.mega, mega)
  assert.equal(saida.itens[1].autor.mega, undefined)
  assert.equal(saida.itens[3].autor.mega, undefined)
  assert.equal(pagina.itens[0].autor.mega, undefined, 'não muda o que veio do relé')

  const sozinha = { envelope: {}, autor: card('rvr_clara'), contagens: {} }
  assert.deepEqual((await comMegasNosAutores(sozinha, consultar, (uid) => links[uid])).autor.mega, mega)
  const respostas = { respostas: [{ envelope: {}, autor: card('rvr_clara') }], postagem: { envelope: {}, autor: card('rvr_bia') } }
  const r = await comMegasNosAutores(respostas, consultar, (uid) => links[uid])
  assert.deepEqual(r.respostas[0].autor.mega, mega)
  assert.equal(r.postagem.autor.mega, undefined)
  assert.equal(await comMegasNosAutores(pagina, null, () => null), pagina)
  assert.equal(await comMegasNosAutores(pagina, consultar, () => null), pagina, 'sem vínculo não consulta nem marca')
})

test('pelo HTTP do relé: perfil, @, página do rover, postagens do rover, a postagem sozinha e a lista ordenada trazem o selo', async () => {
  const { registeredRover, publish } = await import('../helpers/test-relay.js')
  const { start } = await import('../helpers/test-server.js')
  let s
  const consultas = []
  const megaDeLoja = async (v) => { consultas.push(v); return v.uid === s.clara.uid ? mega : null }
  s = await start({ megaDeLoja })
  try {
    s.clara = registeredRover(s.m)
    const bia = registeredRover(s.m)
    const post = publish(s.m, s.clara, 'postagem', { texto: 'Fechei o mês com folga.', topicos: [] })
    publish(s.m, bia, 'postagem', { texto: 'Bom dia.', topicos: [] })
    const perfilHttp = await s.call('GET', `/v1/rovers/${s.clara.uid}`)
    assert.deepEqual(perfilHttp.json.mega, mega)
    assert.deepEqual(consultas[0], { uid: s.clara.uid, emissor: perfilHttp.json.emissor, chave: perfilHttp.json.chave, handle: s.clara.handle })
    assert.deepEqual((await s.call('GET', `/v1/handles/${s.clara.handle}`)).json.mega, mega)
    assert.equal((await s.call('GET', `/v1/rovers/${bia.uid}`)).json.mega, undefined)
    assert.deepEqual((await s.call('GET', `/v1/rovers/${s.clara.uid}/pagina`)).json.rover.mega, mega)
    const lista = await s.call('GET', `/v1/rovers/${s.clara.uid}/postagens?completo=1`)
    assert.deepEqual(lista.json.itens[0].autor.mega, mega)
    const id = post.id ?? post.objeto?.id ?? lista.json.itens[0].envelope.objeto.id
    assert.deepEqual((await s.call('GET', `/v1/postagens/${id}`)).json.autor.mega, mega)
    const todas = await s.call('GET', '/v1/postagens?ordem=novas')
    const daClara = todas.json.itens.find((i) => i.autor.uid === s.clara.uid)
    const daBia = todas.json.itens.find((i) => i.autor.uid === bia.uid)
    assert.deepEqual(daClara.autor.mega, mega)
    assert.equal(daBia.autor.mega, undefined)
  } finally { await s.fechar() }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { consultarColecaoDeLoja } from '../../packages/relay/src/inventario-retrato.js'
import { publish, registeredRover } from '../helpers/test-relay.js'
import { start } from '../helpers/test-server.js'

const publico = { pecas: [{ id: 'qa-pin', nome: 'Peça de teste', tipo: 'acessorio',
  raridade: 'raro', visual: { imagem: '/colecao/qa-pin.png' }, equipada: true }] }

test('visitante consulta recurso atual e a mudança de privacidade durante a consulta invalida a resposta', async (t) => {
  let resultado = { pecas: [] }
  let duranteConsulta = () => {}
  let consultas = 0
  const s = await start({ colecaoDeLoja: async () => {
    consultas += 1
    duranteConsulta()
    return resultado
  } })
  t.after(() => s.fechar())

  const a = registeredRover(s.m, { handle: 'qa_rovera' })
  const b = registeredRover(s.m, { handle: 'qa_roverb', perfil: { listado: false } })
  const ler = (rover) => s.call('GET', `/v1/rovers/${rover.uid}/colecao`, { cabecalhos: { 'if-none-match': '"obsoleto"' } })
  const vazia = { pecas: [] }
  assert.deepEqual((await ler(a)).json, vazia)
  resultado = publico
  assert.deepEqual((await ler(b)).json, vazia)
  assert.equal(consultas, 1, 'não consulta o inventário do perfil não listado')
  const r = await ler(a)
  assert.equal(r.status, 200)
  assert.equal(r.cab.get('cache-control'), 'no-store')
  assert.equal(r.cab.get('etag'), null)
  assert.deepEqual(r.json, publico)
  resultado = { pecas: [{ ...publico.pecas[0], conta: 'qa-conta' }] }
  assert.deepEqual((await ler(a)).json, vazia)
  resultado = publico
  duranteConsulta = () => { publish(s.m, a, 'perfil', { nome: 'QA A', descricao: 'Fixture.', grafo: 'privado' }) }
  assert.deepEqual((await ler(a)).json, vazia)
  await ler(a)
  assert.equal(consultas, 4)
})

test('coleta usa a credencial dedicada e recusa serviços antigos, redirects e respostas inválidas', async () => {
  const chave = 'a'.repeat(64)
  const vinculo = { uid: 'rvr_fixture', handle: 'qa', chave: 'qa-rede', emissor: 'qa-emissor' }
  const usar = (f) => consultarColecaoDeLoja('https://identidade.exemplo.invalid', chave, f)
  assert.equal(consultarColecaoDeLoja(), null)
  assert.throws(() => consultarColecaoDeLoja('http://identidade.exemplo.invalid', chave))
  assert.deepEqual(await usar(async (url, req) => {
    assert.equal(url.pathname, '/interno/folgali/colecao')
    assert.equal(req.headers.authorization, `Bearer ${chave}`)
    assert.equal(req.redirect, 'error')
    assert.equal(req.cache, 'no-store')
    assert.deepEqual(JSON.parse(req.body), vinculo)
    return Response.json({ ok: true, dados: publico })
  })(vinculo), publico)
  for (const r of [new Response(null, { status: 404 }), new Response(null, { status: 503 }),
    Response.json({ ok: true, dados: { peca: 'coroa' } })]) {
    assert.equal(await usar(async () => r)(vinculo), null)
  }
})

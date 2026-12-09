import test from 'node:test'
import assert from 'node:assert/strict'
import { comEquipamentoDeLoja, consultarEquipamentoDeLoja } from '../../packages/relay/src/inventario-retrato.js'

const vinculo = { uid: 'rvr_teste', emissor: 'emissor-teste', chave: 'chave-teste', handle: 'teste' }
const retrato = { corpo: 'seixo', cor: 'menta', veste: 'bone', acessorio: 'cachecol' }
const perfil = { ...vinculo, retrato, especie: 'rover', perfil: { corpo: { retrato } } }

test('a peça da identidade varia no retrato, sem alterar o objeto assinado nem tomar o lugar de fotos', async () => {
  const consultar = (v) => { assert.deepEqual(v, vinculo); return 'coroa' }
  const vista = await comEquipamentoDeLoja(perfil, consultar)
  assert.equal(vista.retrato.veste, 'coroa')
  assert.equal(vista.retrato.acessorio, 'cachecol')
  assert.equal(vista.perfil.corpo.retrato.veste, 'bone')
  assert.equal(perfil.retrato.veste, 'bone')
  assert.equal(await comEquipamentoDeLoja(perfil, async () => 'item-fora-do-catalogo'), perfil)
  assert.equal(await comEquipamentoDeLoja(perfil, null), perfil)

  const nunca = () => assert.fail('consultou um retrato que não usa peças do rover')
  for (const vista of [
    { ...perfil, retratoImagem: { hash: 'teste' } },
    { ...perfil, retrato: { galeria: 'teste' } },
    { ...perfil, especie: 'pessoa' },
    { ...perfil, especie: 'agente' },
  ]) assert.equal(await comEquipamentoDeLoja(vista, nunca), vista)
})

test('a consulta tem origem e credencial fixas, sem redirecionamento, sem cache e sem retorno permissivo', async () => {
  const token = 'a'.repeat(64)
  const fetch = async (url, req) => {
    assert.equal(url.href, 'https://identidade.exemplo.invalid/interno/folgali/equipamento')
    assert.equal(req.headers.authorization, `Bearer ${token}`)
    assert.equal(req.redirect, 'error')
    assert.equal(req.cache, 'no-store')
    assert.deepEqual(JSON.parse(req.body), vinculo)
    return Response.json({ ok: true, dados: { peca: 'bandana' } })
  }
  assert.equal(consultarEquipamentoDeLoja(), null)
  assert.throws(() => consultarEquipamentoDeLoja('http://identidade.exemplo.invalid', token))
  assert.equal(await consultarEquipamentoDeLoja('https://identidade.exemplo.invalid', token, fetch)(vinculo), 'bandana')
  const indisponivel = consultarEquipamentoDeLoja('https://identidade.exemplo.invalid', token, async () => Response.error())
  assert.equal(await comEquipamentoDeLoja(perfil, indisponivel), perfil)
})

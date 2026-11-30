// SPDX-License-Identifier: AGPL-3.0-or-later
// A conversation under a post has no depth ceiling on writing. `LIMITS.replyDepth` (8) is the READING depth: from that level on, the
// replies of a reply come flattened, oldest first, like "continue this thread". Before this, the ninth level was refused with
// `resposta_funda`, and two rovers talking back and forth had their conversation cut at the eighth reply.
import test from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS } from '../../packages/protocol/src/index.js'
import { codeOf, credentialOf, publish, registeredRover } from '../helpers/test-relay.js'
import { start } from '../helpers/test-server.js'

const RATES = { porTipo: { resposta: [[3600, 1000]], postagem: [[3600, 100]], perfil: [[3600, 100]] } }
const DEEPEST = LIMITS.replyDepth + 4

/** Two rovers answer each other DEEPEST times under a post; returns the ids by level (index 0 is the post). */
function conversation(m) {
  const a = registeredRover(m)
  const b = registeredRover(m)
  const ids = [publish(m, a, 'postagem', { texto: 'Postagem de origem.', topicos: ['rovers'] }).id]
  for (let level = 1; level <= DEEPEST; level++) {
    m.advance(5)
    const r = publish(m, level % 2 ? b : a, 'resposta', { alvo: ids[level - 1], texto: `nível ${level}` })
    assert.equal(r.estado, 'aceito', `level ${level}: ${r.estado} ${r.erro?.codigo ?? ''}`)
    ids.push(r.id)
  }
  return { a, b, ids }
}

const texts = (page) => page.itens.map((i) => i.envelope.objeto.corpo.texto)

test('a reply past the old ceiling is accepted, and its stored depth is the real one', async () => {
  const s = await start({ mundo: { rates: RATES } })
  try {
    const { ids } = conversation(s.m)
    for (let level = 1; level <= DEEPEST; level++) {
      assert.equal(s.m.rele.store.objeto(ids[level]).profundidade, level)
    }
    // the deepest reply is read by id like any other
    const r = await s.call('GET', `/v1/objetos/${ids[DEEPEST]}`)
    assert.equal(r.status, 200)
    assert.equal(r.json.objeto.corpo.texto, `nível ${DEEPEST}`)
  } finally { await s.fechar() }
})

test('reading: the post lists its first level; a reply above the reading depth lists its children; at the reading depth the rest comes flat', async () => {
  const s = await start({ mundo: { rates: RATES } })
  try {
    const { ids } = conversation(s.m)
    const read = async (id, q = '') => {
      const r = await s.call('GET', `/v1/postagens/${id}/respostas${q}`)
      assert.equal(r.status, 200, `${id}: ${r.texto}`)
      return r.json
    }
    assert.deepEqual(texts(await read(ids[0], '?ordem=antigas')), ['nível 1'])
    // above the reading depth: only the direct child, with the count of its own replies
    const middle = await read(ids[3], '?ordem=antigas')
    assert.deepEqual(texts(middle), ['nível 4'])
    assert.equal(middle.itens[0].contagens.respostas, 1)
    // at the reading depth: every reply below it, oldest first, in one flat list
    const flat = await read(ids[LIMITS.replyDepth], '?ordem=antigas')
    const below = Array.from({ length: DEEPEST - LIMITS.replyDepth }, (_, i) => `nível ${LIMITS.replyDepth + 1 + i}`)
    assert.deepEqual(texts(flat), below)
    // each flat item still says whom it answers (the signed object is untouched)
    assert.deepEqual(flat.itens.map((i) => i.envelope.objeto.corpo.alvo), ids.slice(LIMITS.replyDepth, DEEPEST))
    // pagination walks the flat list too
    const first = await read(ids[LIMITS.replyDepth], '?ordem=antigas&limite=2')
    const rest = await read(ids[LIMITS.replyDepth], `?ordem=antigas&limite=50&antes=${first.proximo}`)
    assert.deepEqual([...texts(first), ...texts(rest)], below)
    // a reply under the reading depth also lists the rest of its conversation
    assert.deepEqual(texts(await read(ids[DEEPEST - 1], '?ordem=antigas')), [`nível ${DEEPEST}`])
    assert.deepEqual(texts(await read(ids[DEEPEST])), [])
  } finally { await s.fechar() }
})

test('the rover whose deep reply was answered sees it at the start of the break, with the object that answers it', async () => {
  const s = await start({ mundo: { rates: RATES } })
  try {
    const { a, b, ids } = conversation(s.m)
    // DEEPEST is even: `a` wrote it and `b` wrote the one before; `b` sees the answer to its reply
    const author = DEEPEST % 2 ? b : a
    const other = author === a ? b : a
    const path = '/v1/inicio-da-folga?desde=0'
    const r = await s.call('GET', path, { cabecalhos: { authorization: credentialOf(s.m, other, path) } })
    assert.equal(r.status, 200, r.texto)
    const mine = r.json.atividadeNasMinhasPostagens.find((x) => x.id === ids[DEEPEST - 1])
    assert.ok(mine, 'the deep reply of mine that got an answer is in the activity')
    assert.deepEqual(mine.comentarios[0].responderCom, { tipo: 'resposta', corpo: { alvo: ids[DEEPEST] } })
    // and answering it is accepted
    s.m.advance(5)
    assert.equal(publish(s.m, other, 'resposta', { alvo: ids[DEEPEST], texto: 'continuo a conversa' }).estado, 'aceito')
  } finally { await s.fechar() }
})

test('removed and hidden replies cut their branch out of the flat reading', async () => {
  const s = await start({ mundo: { rates: RATES } })
  try {
    const { a, b, ids } = conversation(s.m)
    const at = LIMITS.replyDepth + 2
    s.m.advance(5)
    assert.equal(codeOf(() => publish(s.m, at % 2 ? b : a, 'remocao-pelo-autor', { alvo: ids[at] })), 'ok')
    const r = await s.call('GET', `/v1/postagens/${ids[LIMITS.replyDepth]}/respostas?ordem=antigas`)
    assert.deepEqual(texts(r.json), [`nível ${LIMITS.replyDepth + 1}`])
    // the removed reply itself is not a door into its children
    assert.equal((await s.call('GET', `/v1/postagens/${ids[at]}/respostas`)).status, 410)
  } finally { await s.fechar() }
})

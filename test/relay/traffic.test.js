// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict'
import test from 'node:test'
import { ORIGIN_ABUSE, RELAY_LOAD } from '../../packages/protocol/src/index.js'
import { createRelayServer } from '../../packages/relay/src/http.js'
import { operate } from '../../packages/relay/src/operations.js'
import { OriginGuard } from '../../packages/relay/src/traffic.js'
import { credentialOf, newWorld, registeredRover } from '../helpers/test-relay.js'
import { TOKEN } from '../helpers/test-server.js'

// Exercise the actual request listener, including protocol errors and logging, without a socket.
function fixture(t, options = {}) {
  const world = newWorld()
  t.after(() => world.store.db.close())
  const logs = []
  const state = { now: 0, delay: 0, origin: 'shared-visitor' }
  const server = createRelayServer({
    rele: world.rele, tokenAdmin: TOKEN, registrar: event => logs.push(event),
    origemDe: () => state.origin, burstClock: () => state.now, loadProbe: () => state.delay, ...options
  })
  const [handle] = server.listeners('request')
  async function call(url = '/v1/info', method = 'GET', authorization) {
    const response = {}
    await handle({ url, method, headers: { authorization } }, {
      writeHead(status, headers) { Object.assign(response, { status, headers }) },
      end(text) { response.body = JSON.parse(text) }
    })
    return response
  }
  return { state, logs, world, call }
}

function limited(response, seconds) {
  assert.equal(response.status, 429)
  assert.equal(response.body.erro.codigo, 'limite_de_taxa')
  assert.equal(response.body.erro.retryAfterS, seconds)
  assert.equal(response.headers['retry-after'], String(seconds))
}

test('300 public reads, 40 writes and 40 verified rover requests refill independently', async t => {
  const { world, state, call } = fixture(t)
  const rover = registeredRover(world, { handle: 'orion' })
  const signature = credentialOf(world, rover, '/v1/info')
  const signed = () => call('/v1/info', 'GET', signature)
  const write = () => call('/v1/objetos', 'POST')
  for (let i = 0; i < 300; i++) assert.equal((await call()).status, 200)
  limited(await call(), 1)
  for (let i = 0; i < 40; i++) {
    assert.equal((await signed()).status, 200)
    assert.equal((await write()).status, 415)
  }
  limited(await write(), 1)
  limited(await signed(), 1)
  state.now++
  for (let i = 0; i < 50; i++) assert.equal((await call()).status, 200)
  limited(await call(), 1)
  for (let i = 0; i < 8; i++) {
    assert.equal((await signed()).status, 200)
    assert.equal((await write()).status, 415)
  }
  limited(await signed(), 1)
  limited(await write(), 1)
})

test('load sheds reads first, writes only at critical delay, then recovers without charging the origin', async t => {
  const { call, state } = fixture(t)
  state.delay = RELAY_LOAD.readDelayMs
  for (let i = 0; i < 310; i++) limited(await call(), RELAY_LOAD.retryAfterS)
  assert.equal((await call('/v1/objetos', 'POST')).status, 415)
  state.delay = RELAY_LOAD.criticalDelayMs
  limited(await call('/v1/objetos', 'POST'), RELAY_LOAD.retryAfterS)
  state.delay = 0
  assert.equal((await call()).status, 200)
  assert.equal((await call('/v1/objetos', 'POST')).status, 415)
  const admin = await call('/v1/admin/denuncias', 'GET', `Bearer ${TOKEN}`)
  assert.equal(admin.body.traffic.shedReads, 310)
  assert.equal(admin.body.traffic.shedWrites, 1)
  assert.equal(admin.body.traffic.penalties, 0)
})

test('suspicious reads are reported and still served: the site behind one address never closes for everyone', async t => {
  const { call, logs, state } = fixture(t)
  for (let i = 0; i < ORIGIN_ABUSE.notFound; i++) assert.equal((await call('/missing/' + i)).status, 404)
  for (let i = 0; i < ORIGIN_ABUSE.badCredentials; i++) assert.equal((await call('/v1/info', 'GET', 'Rover-Assinatura invalid')).status, 200)
  assert.equal((await call()).status, 200)
  assert.equal((await call('/v1/info', 'POST')).status, 405, 'a read scan never holds back the writes')
  const suspects = logs.filter(e => e.evento === 'origin_suspect')
  assert.equal(suspects.length, 1, 'one report per window')
  assert.match(suspects[0].originHash, /^[a-f0-9]{64}$/)
  assert.equal(logs.filter(e => e.evento === 'origin_penalty').length, 0)
  assert.ok(!JSON.stringify(logs).includes(state.origin))
})

test('by default failing writes are reported and never held back, even behind a busy reader', async t => {
  const { call, logs, state } = fixture(t)
  for (let i = 0; i < 100; i++) {
    state.now += 0.1
    assert.equal((await call()).status, 200)
  }
  for (let i = 0; i < ORIGIN_ABUSE.refusals * 2; i++) {
    state.now += 0.2
    assert.equal((await call('/v1/info', 'POST')).status, 405)
  }
  assert.equal(logs.filter(e => e.evento === 'origin_penalty').length, 0)
  const suspects = logs.filter(e => e.evento === 'origin_suspect')
  assert.ok(suspects.length >= 1)
  assert.equal(suspects[0].onlyWrites, true)
  assert.ok(!JSON.stringify(logs).includes(state.origin))
  const admin = await call('/v1/admin/denuncias', 'GET', `Bearer ${TOKEN}`)
  assert.equal(admin.body.traffic.penalties, 0)
  assert.equal(admin.body.traffic.blocked, 0)
})

test('writes that mostly fail are held back for growing periods while reads keep being served', async t => {
  const { call, logs, state } = fixture(t, { blockFailingWrites: true })
  const refusedWrites = async () => {
    for (let i = 0; i < ORIGIN_ABUSE.refusals; i++) {
      state.now += 0.2
      assert.equal((await call('/v1/info', 'POST')).status, 405)
    }
  }
  await refusedWrites()
  limited(await call('/v1/info', 'POST'), 30)
  assert.equal((await call()).status, 200)
  state.now += 30
  await refusedWrites()
  limited(await call('/v1/info', 'POST'), 60)
  assert.equal((await call()).status, 200)
  const events = logs.filter(e => e.evento === 'origin_penalty')
  assert.equal(events.length, 2)
  assert.equal(events[0].originHash, events[1].originHash)
  assert.ok(!JSON.stringify(logs).includes(state.origin))
  state.origin = 'other-visitor'
  assert.equal((await call('/v1/info', 'POST')).status, 405)
  assert.equal((await call()).body.traffic, undefined)
  assert.equal((await call('/v1/admin/denuncias')).status, 401)
  const admin = await call('/v1/admin/denuncias', 'GET', `Bearer ${TOKEN}`)
  assert.equal(admin.body.traffic.penalties, 2)
  assert.equal(admin.body.traffic.blocked, 2)
})

test('a busy origin with occasional misses and many rate limits stays usable', async t => {
  const { state, call } = fixture(t)
  for (let i = 0; i < 3000; i++) {
    if (i % 50 === 0) state.now++
    assert.equal((await call(i % 50 ? '/v1/info' : '/missing')).status, i % 50 ? 200 : 404)
  }
  for (let i = 0; i < 500; i++) await call()
  limited(await call(), 1)
  state.now++
  assert.equal((await call()).status, 200)
})

test('sliding samples expire, repeat penalties cap and decay, salts differ and origin memory is bounded', () => {
  let now = 0
  const events = []
  const make = () => new OriginGuard(event => events.push(event), () => now, { block: true })
  const guard = make()
  const scan = (g, n = ORIGIN_ABUSE.notFound) => {
    for (let i = 0; i < n; i++) g.record('visitor', 404, false, true)
  }
  scan(guard, 1)
  now += ORIGIN_ABUSE.windowS
  scan(guard, ORIGIN_ABUSE.notFound - 1)
  assert.equal(guard.wait('visitor'), 0)
  scan(guard, 1)
  scan(make())
  assert.notEqual(events[0].originHash, events[1].originHash)
  for (const duration of [60, 120, 240, 480, 900, 900]) {
    now += guard.wait('visitor')
    scan(guard)
    assert.equal(guard.wait('visitor'), duration)
  }
  now += ORIGIN_ABUSE.maxPenaltyS + ORIGIN_ABUSE.repeatS
  scan(guard)
  assert.equal(guard.wait('visitor'), 30)
  for (let i = 0; i < ORIGIN_ABUSE.maxOrigins; i++) guard.record(String(i), 200)
  assert.equal(guard.size, ORIGIN_ABUSE.maxOrigins)
  assert.equal(guard.wait('visitor'), 0)
})

test('only the direct local health check survives critical load on the hosted relay', async t => {
  const world = newWorld()
  t.after(() => world.store.db.close())
  const server = operate(createRelayServer({ rele: world.rele, loadProbe: () => RELAY_LOAD.criticalDelayMs }))
  const check = (remoteAddress, headers = {}, url = '/v1/info') => new Promise(resolve => {
    const req = { method: 'GET', url, headers, socket: { localAddress: 'self', remoteAddress } }
    server.emit('request', req, { setHeader() {}, writeHead: resolve, end() {} })
  })
  assert.equal(await check('self'), 200)
  assert.equal(await check('remote'), 429)
  assert.equal(await check('self', { 'x-forwarded-for': 'visitor' }), 429)
  assert.equal(await check('self', { 'cf-connecting-ip': 'visitor' }), 429)
  assert.equal(await check('self', {}, '/v1/postagens'), 429)
})

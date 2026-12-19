// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { createRelayServer } from '../../packages/relay/src/http.js'
import { deviceOptions } from '../../packages/relay/src/device-options.js'
import { worldWithMedia } from '../helpers/media.js'

const token = () => randomBytes(32).toString('base64url')
function settings() {
  return {
    RH_SOCIAL_HOST: 'folgali.com',
    RH_SOCIAL_IDENTITY: 'https://identity.test',
    RH_SOCIAL_ISSUER_PUBLIC_KEY: generateKeyPairSync('ed25519').publicKey.export({format: 'pem', type: 'spki'}),
    RH_SOCIAL_LIVE_TOKEN: token(), RH_SOCIAL_RELAY_TOKEN: token()
  }
}

test('social startup requires a canonical host, issuer, separate credentials and standing authorization', t => {
  const w = worldWithMedia({mensagens: true})
  t.after(w.apagar)
  const env = settings()
  for (const change of [
    {RH_SOCIAL_IDENTITY: 'http://identity.test'}, {RH_SOCIAL_IDENTITY: 'https://identity.test/path'},
    {RH_SOCIAL_IDENTITY: 'http://127.0.0.1'}, {RH_SOCIAL_HOST: 'other.test'}, {RH_SOCIAL_ISSUER_PUBLIC_KEY: ''},
    {RH_SOCIAL_LIVE_TOKEN: env.RH_SOCIAL_RELAY_TOKEN}, {RELAY_ADMIN_TOKEN: env.RH_SOCIAL_LIVE_TOKEN},
    {RELAY_ROVER_GALLERY_TOKEN: env.RH_SOCIAL_RELAY_TOKEN}
  ]) assert.throws(() => deviceOptions(w.rele, {...env, ...change}))
  for (const change of [{midia: null}, {mensagens: null}, {acceptsAuthorization: false}]) {
    assert.throws(() => deviceOptions({...w.rele, ...change}, env))
  }
  assert.ok(deviceOptions(w.rele, env).deviceHost)
})

test('only the private gateway gets separate rover budgets and an unsigned host cannot write', async t => {
  const w = worldWithMedia({mensagens: true})
  t.after(w.apagar)
  const {uid} = w.rover()
  const other = w.rover()
  const opts = deviceOptions(w.rele, settings())
  const server = createRelayServer({rele: w.rele, ...opts, burstClock: () => 0, writeBurst: {capacity: 2, perSecond: 1}})
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const call = async (headers, path = '/interno/social') => {
    const res = await fetch(base + path, {method: 'POST', headers: {'content-type': 'application/json', ...headers},
      body: JSON.stringify({op: 'registered', args: [uid]})})
    await res.text()
    return res.status
  }
  const auth = {authorization: 'Bearer ' + opts.deviceToken, 'x-social-lane': uid}
  assert.equal((await fetch(base + '/interno/social')).status, 404)
  assert.equal(await call({}, '/v1/folgali/host'), 409)
  assert.equal(await call({...auth, 'x-forwarded-for': '192.0.2.1'}), 404)
  assert.equal(await call({'x-social-lane': other.uid}), 429)
  assert.equal(await call(auth), 200)
  assert.equal(await call(auth), 200)
  assert.equal(await call(auth), 429)
  assert.equal(await call({...auth, 'x-social-lane': other.uid}), 200)
  assert.equal((await fetch(base + '/v1/info')).status, 200)
})

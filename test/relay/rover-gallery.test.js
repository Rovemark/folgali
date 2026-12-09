import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cleanImage } from '../../packages/protocol/src/index.js'
import { Relay } from '../../packages/relay/src/relay.js'
import { Store } from '../../packages/relay/src/store.js'
import { syntheticPng, publishImage } from '../helpers/media.js'
import { registeredRover } from '../helpers/test-relay.js'
import { TOKEN, start } from '../helpers/test-server.js'

const bytes = (seed) => syntheticPng({ semente: seed })
const token = randomBytes(32).toString('base64url')
const ownerA = randomBytes(32).toString('base64url')
const ownerB = randomBytes(32).toString('base64url')
const accountA = randomBytes(32).toString('base64url')
const accountB = randomBytes(32).toString('base64url')
const pathOf = (rover) => '/interno/folgali/galeria/' + rover.uid
const headers = (o = ownerA, limit = '6', credential = token) => ({
  authorization: 'Bearer ' + credential, 'x-folgali-galeria-titular': o, 'x-folgali-galeria-cota': limit,
  'x-folgali-galeria-conta': o === ownerA ? accountA : accountB,
})

async function setup(t, enabled = true) {
  const dir = mkdtempSync(join(tmpdir(), 'qa-rover-gallery-'))
  const s = await start({ galleryToken: enabled ? token : null, mundo: { midia: { dir } } })
  t.after(async () => { await s.fechar(); s.m.store.fechar(); rmSync(dir, { recursive: true, force: true }) })
  return s
}

test('gallery bridge is disabled by default and a media credential is not a gallery credential', async (t) => {
  const s = await setup(t, false)
  const rover = registeredRover(s.m)
  assert.equal((await s.call('GET', pathOf(rover), { cabecalhos: headers() })).status, 404)
  const active = await setup(t)
  const path = pathOf(registeredRover(active.m))
  assert.equal((await active.call('GET', path)).status, 404)
  assert.equal((await active.call('GET', path, { cabecalhos: headers(ownerA, '6', TOKEN) })).status, 404)
  assert.equal((await active.call('PUT', path, { cabecalhos: headers(ownerA, 'NaN'), bruto: bytes(1) })).status, 422)
})

test('the final slot is atomic, retries are idempotent, and a downgrade does not remove photos', async (t) => {
  const s = await setup(t)
  const path = pathOf(registeredRover(s.m))
  const put = (seed, limit = '6') => s.call('PUT', path, { cabecalhos: headers(ownerA, limit), bruto: bytes(seed) })
  const list = () => s.call('GET', path, { cabecalhos: headers() })
  for (let i = 1; i <= 5; i++) assert.equal((await put(i)).status, 201)
  const raced = await Promise.all([put(6), put(7)])
  assert.deepEqual(raced.map((r) => r.status).sort(), [201, 409])
  assert.equal((await list()).json.usadas, 6)
  assert.equal((await put(8, '30')).status, 201)
  assert.equal((await put(1)).status, 200)
  assert.equal((await put(9)).status, 409)
  assert.equal((await list()).json.usadas, 7)
  const deletePhoto = (seed) => s.call('DELETE', path + '/' + cleanImage(bytes(seed)).hash, { cabecalhos: headers() })
  assert.equal((await deletePhoto(8)).status, 200)
  assert.equal((await put(9)).status, 409)
  assert.equal((await deletePhoto(5)).status, 200)
  assert.equal((await put(9)).status, 201)
  assert.equal((await list()).json.usadas, 6)
})

test('private references share blobs without exposing them or breaking public media and collection', async (t) => {
  const s = await setup(t)
  const rover = registeredRover(s.m)
  const path = pathOf(rover)
  const photo = bytes(112)
  const { hash } = cleanImage(photo)
  const albumPhoto = path + '/' + hash
  const upload = (o) => s.call('PUT', path, { cabecalhos: headers(o), bruto: photo })
  assert.equal((await upload(ownerA)).status, 201)
  assert.equal((await s.call('GET', albumPhoto, { cabecalhos: headers(ownerB) })).status, 404)
  assert.equal((await s.call('DELETE', albumPhoto, { cabecalhos: headers(ownerB) })).status, 404)
  assert.equal((await s.call('GET', '/v1/midia/' + hash)).status, 404)
  s.m.advance(7201)
  s.m.rele.midia.collect()
  const privateResponse = await fetch(s.base + albumPhoto, { headers: headers() })
  assert.equal(privateResponse.headers.get('cache-control'), 'private, no-store')
  assert.ok(Buffer.from(await privateResponse.arrayBuffer()).equals(photo))
  assert.equal((await upload(ownerB)).status, 201)
  assert.equal(s.m.store.um('SELECT COUNT(*) AS n FROM midia').n, 1)
  const erase = (o) => s.call('DELETE', albumPhoto, { cabecalhos: headers(o) })
  assert.equal((await erase(ownerA)).status, 200)
  s.m.rele.midia.collect()
  assert.equal((await s.call('GET', albumPhoto, { cabecalhos: headers(ownerB) })).status, 200)
  publishImage(s.m, rover, photo)
  assert.equal((await erase(ownerB)).status, 200)
  s.m.rele.midia.collect()
  assert.equal((await s.call('GET', albumPhoto, { cabecalhos: headers(ownerB) })).status, 404)
  assert.equal((await s.call('GET', '/v1/midia/' + hash)).status, 200)
  assert.equal(JSON.stringify(s.logs).includes(hash), false)
  assert.equal(JSON.stringify(s.logs).includes(ownerA), false)
})

test('a file-backed album survives reopening, pages newest first and keeps removals', async (t) => {
  const s = await setup(t)
  const rover = registeredRover(s.m)
  const dir = s.m.rele.midia.dir
  const db = join(dir, 'album.sqlite')
  s.m.store.db.prepare('VACUUM INTO ?').run(db)
  function reopen() {
    return new Relay({
      store: new Store(db), provedor: s.m.provedor, relogio: () => s.m.relogio.agora,
      reportSecret: randomBytes(32), midia: { dir },
    })
  }
  const writer = reopen()
  try {
    for (let i = 1; i <= 25; i++) writer.midia.putGalleryPhoto(rover.uid, ownerA, null, bytes(i))
    writer.midia.removeGalleryPhoto(rover.uid, ownerA, cleanImage(bytes(25)).hash)
    writer.midia.putGalleryPhoto(rover.uid, ownerA, null, bytes(26))
  } finally {
    writer.store.fechar()
  }
  const reader = reopen()
  try {
    const page = reader.midia.gallery(rover.uid, ownerA, null)
    assert.equal(page.usadas, 25)
    assert.equal(page.fotos.length, 24)
    assert.equal(page.fotos[0].hash, cleanImage(bytes(26)).hash)
    assert.deepEqual(reader.midia.gallery(rover.uid, ownerA, page.antes).fotos.map(({ hash }) => hash), [cleanImage(bytes(1)).hash])
    assert.throws(() => reader.midia.galleryPhoto(rover.uid, ownerA, cleanImage(bytes(25)).hash), { codigo: 'nao_encontrado' })
    assert.ok(reader.midia.galleryPhoto(rover.uid, ownerA, cleanImage(bytes(26)).hash).bytes.equals(bytes(26)))
  } finally {
    reader.store.fechar()
  }
})

test('account erasure covers transferred legacy albums, preserves other references, and blocks late writes', async (t) => {
  const s = await setup(t)
  const former = registeredRover(s.m)
  const current = registeredRover(s.m)
  const { hash } = cleanImage(bytes(133))
  const old = s.m.rele.midia.putGalleryPhoto(former.uid, ownerA, 6, bytes(134)).hash
  s.m.rele.midia.putGalleryPhoto(current.uid, ownerA, 6, bytes(133), accountA)
  s.m.rele.midia.putGalleryPhoto(current.uid, ownerB, 6, bytes(133), accountB)
  const api = '/interno/folgali/galeria'
  assert.deepEqual((await s.call('GET', api + '/legado', { cabecalhos: headers() })).json.rovers, [former.uid])
  assert.equal((await s.call('POST', api + '/conta-apagada', { corpo: { conta: accountA, antigos: [] } })).status, 404)
  const erase = () => s.call('POST', api + '/conta-apagada', {
    cabecalhos: headers(), corpo: { conta: accountA, antigos: [{ rover: former.uid, titular: ownerA }] },
  })
  assert.equal((await erase()).status, 200)
  assert.equal((await erase()).status, 200)
  assert.equal((await s.call('GET', pathOf(former) + '/' + old, { cabecalhos: headers() })).status, 404)
  assert.equal((await s.call('GET', pathOf(current) + '/' + hash, { cabecalhos: headers() })).status, 404)
  assert.equal((await s.call('GET', pathOf(current) + '/' + hash, { cabecalhos: headers(ownerB) })).status, 200)
  assert.equal((await s.call('PUT', pathOf(current), { cabecalhos: headers(), bruto: bytes(135) })).status, 404)
  s.m.rele.midia.collect()
  assert.equal(s.m.store.um('SELECT 1 FROM midia WHERE hash = :hash', { hash: old }), null)
  assert.ok(s.m.store.um('SELECT 1 FROM midia WHERE hash = :hash', { hash }))
})

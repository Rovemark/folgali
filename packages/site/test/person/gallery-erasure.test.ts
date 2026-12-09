import { createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { expect, it, vi } from 'vitest'
import { POST } from '@/app/api/rovemark/conta-apagada/route'
import { galleryAccount, galleryOwner } from '@/lib/folgali/gallery-bridge'
import { consentOf, linkedOf, readSession, recordConsent, saveSession, setHangarRovers, setRoverBadgePreference, roverBadgePreference, _forget } from '@/lib/folgali/vault'
import { _forgetQueue } from '@/lib/folgali/rover-queue'

vi.mock('server-only', () => ({}))
const require = createRequire(import.meta.url)
const { start } = require('../../../../test/helpers/test-server.js')
const { registeredRover } = require('../../../../test/helpers/test-relay.js')
const { syntheticPng } = require('../../../../test/helpers/media.js')

it('removes local authorization before relay delivery, retries and erases unlinked legacy references on signed account deletion', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'folgali-erasure-qa-'))
  const shared = randomBytes(32).toString('hex')
  const relay = await start({ galleryToken: shared, mundo: { midia: { dir: join(dir, 'midia') } } })
  try {
    vi.stubEnv('FOLGALI_CLIENT', 'http')
    vi.stubEnv('FOLGALI_RELAY_URL', relay.base)
    vi.stubEnv('FOLGALI_DATA_DIR', join(dir, 'site'))
    vi.stubEnv('RVM_FOLGALI_SECRET', shared)
    vi.stubEnv('FOLGALI_ROVER_GALLERY_TOKEN', shared)
    // Erasure must work even when the gallery is hidden.
    vi.stubEnv('FOLGALI_PRIVATE_ROVER_GALLERY', '')
    const old = registeredRover(relay.m)
    const current = registeredRover(relay.m)
    const a = 'p_delete_gallery_fixture'
    const b = 'p_keep_gallery_fixture'
    for (const pessoa of [a, b]) recordConsent(pessoa)
    setHangarRovers(a, [{ uid: current.uid, handle: current.handle, name: 'Pipa' }])
    saveSession('badge-sid', { pessoa: a, nome: 'Conta sintética', fichas: { at: 'fake-at', rt: 'fake-rt' }, venceEm: Date.now() + 900_000 }, 'fixture')
    expect(setRoverBadgePreference(current.uid, a, 'badge-sid', true)).toBe(true)
    const png = syntheticPng()
    const legacy = relay.m.rele.midia.putGalleryPhoto(old.uid, galleryOwner(old.uid, a), 6, png)
    const keep = relay.m.rele.midia.putGalleryPhoto(current.uid, galleryOwner(current.uid, b), 6, png, galleryAccount(b))
    relay.m.rele.midia.putGalleryPhoto(current.uid, galleryOwner(current.uid, a), 6, png, galleryAccount(a))
    const body = JSON.stringify({ pessoa: a })
    const t = Math.floor(Date.now() / 1000)
    const sig = createHmac('sha256', shared).update(`${t}.${body}`).digest('hex')
    const notify = (signature = `t=${t},v1=${sig}`) => POST(new NextRequest('http://127.0.0.1/api/rovemark/conta-apagada', {
      method: 'POST', body, headers: { 'content-type': 'application/json', 'x-rvm-assinatura': signature },
    }))
    expect((await notify('invalid')).status).toBe(401)
    expect(readSession('badge-sid')).not.toBeNull()
    vi.stubGlobal('fetch', async () => Response.json({}, { status: 503 }))
    expect((await notify()).status).toBe(503)
    expect(readSession('badge-sid')).toBeNull()
    expect(consentOf(a)).toBeNull()
    expect(linkedOf(a)).toEqual([])
    expect(roverBadgePreference(current.uid)).toBeNull()
    expect(relay.m.rele.midia.gallery(old.uid, galleryOwner(old.uid, a), null).usadas).toBe(1)
    vi.unstubAllGlobals()
    expect(await (await notify()).json()).toEqual({ ok: true })
    expect(await (await notify()).json()).toEqual({ ok: true })
    expect(() => relay.m.rele.midia.galleryPhoto(old.uid, galleryOwner(old.uid, a), legacy.hash)).toThrow()
    expect(relay.m.rele.midia.gallery(current.uid, galleryOwner(current.uid, a), null).usadas).toBe(0)
    expect(relay.m.rele.midia.galleryPhoto(current.uid, galleryOwner(current.uid, b), keep.hash)).toBeTruthy()
    expect(consentOf(b)).not.toBeNull()
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    _forget()
    _forgetQueue()
    await relay.fechar()
    relay.m.store.fechar()
    rmSync(dir, { recursive: true, force: true })
  }
})

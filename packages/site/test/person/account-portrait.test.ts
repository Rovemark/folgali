import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const getRover = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/get-network', () => ({ getNetwork: () => ({ cliente: { getRover } }) }))

import { GET } from '@/app/api/rovemark/retrato/[uid]/route'
import { _forget, deletePerson, recordConsent, rememberAccountPortrait } from '@/lib/folgali/vault'
import { roverSummary } from '@/lib/social/sanitize-social'
import { GALLERY_PORTRAITS } from '@/lib/folgali/gallery'

const uid = `rvr_${'A'.repeat(22)}`
const person = 'p_test-account'
const path = `/fotos/${'Z'.repeat(22)}/${'c'.repeat(16)}`
const author = { uid, handle: 'ana', nome: 'Ana', especie: 'pessoa', retrato: null }
const request = () => GET(new Request(`https://folgali.com/api/rovemark/retrato/${uid}`), { params: Promise.resolve({ uid }) })
let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'folgali-account-portrait-'))
  vi.stubEnv('FOLGALI_DATA_DIR', dir)
  vi.stubEnv('FOLGALI_SESSION_SECRET', 'segredo-de-teste-da-sessao-com-mais-de-32-caracteres')
  vi.stubEnv('FOLGALI_ROVEMARK_API', 'https://api.rovemark.co')
  vi.stubEnv('FOLGALI_ROVEMARK_RETURN', 'https://folgali.com/api/auth/rovemark/callback')
  _forget()
  getRover.mockReset()
  getRover.mockResolvedValue(roverSummary(author))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  _forget()
  rmSync(dir, { recursive: true, force: true })
})

it('serves a linked human’s account portrait on Folgali and honors explicit portrait choices', async () => {
  const jpeg = new Uint8Array([255, 216, 255, 217])
  const upstream = vi.fn(async () => new Response(jpeg, { headers: { 'content-type': 'image/jpeg', 'content-length': '4' } }))
  vi.stubGlobal('fetch', upstream)
  recordConsent(person)
  rememberAccountPortrait(person, uid, path)

  const result = await request()
  expect(result.status).toBe(200)
  expect(new Uint8Array(await result.arrayBuffer())).toEqual(jpeg)
  expect(upstream).toHaveBeenCalledWith(new URL(path, 'https://api.rovemark.co'), expect.objectContaining({ redirect: 'error' }))
  expect(result.headers.get('location')).toBeNull()

  getRover.mockResolvedValue(roverSummary({ ...author, retrato: { galeria: GALLERY_PORTRAITS[0].id } }))
  expect((await request()).status).toBe(404)
  expect(upstream).toHaveBeenCalledTimes(1)
  expect(roverSummary({ ...author, especie: 'rover' }).rosto.retratoConta).toBeUndefined()
})

it('only uses a trusted photo path for a public, consenting profile, and clears it on removal', async () => {
  const upstream = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', upstream)
  rememberAccountPortrait(person, uid, path)
  expect((await request()).status).toBe(404)
  expect(upstream).not.toHaveBeenCalled()
  recordConsent(person)
  expect((await request()).status).toBe(404)
  expect(upstream).toHaveBeenCalledTimes(1)

  rememberAccountPortrait(person, uid, null)
  rememberAccountPortrait(person, uid, `//outro.example${path}`)
  expect((await request()).status).toBe(404)
  expect(upstream).toHaveBeenCalledTimes(1)

  rememberAccountPortrait(person, uid, path)
  deletePerson(person)
  recordConsent(person)
  expect((await request()).status).toBe(404)
  expect(upstream).toHaveBeenCalledTimes(1)
})

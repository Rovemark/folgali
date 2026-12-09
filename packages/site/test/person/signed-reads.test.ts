// A closed community read as its member: the server sends a credential the browser signed ONLY for its exact path, only while it is
// fresh and only when the signer is the signed-in person; it asks the browser to sign only what failed without a credential, and never
// a path of somebody else's own list.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const jar = vi.hoisted(() => ({ reads: [] as { path: string; auth?: string; until: number }[], uid: 'rvr_ORION00000000000000000' as string | null }))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
vi.mock('@/lib/folgali/session', () => ({
  accessForRender: async () => jar.uid ? { sid: 'id', secret: 'secret', who: { pessoa: 'p_1', nome: 'Orion', at: 'at' } } : null,
  hasSessionCookie: () => true,
}))
vi.mock('@/lib/folgali/vault', () => ({
  renderReadsOf: (_sid: string, _person: string, _secret: string, now: number) => jar.reads.filter((r) => r.until > now),
}))
vi.mock('@/lib/folgali/issuers', () => ({ issuersReady: () => ({ login: {}, relay: 'http://r', issuer: 'http://i' }), knownUid: () => jar.uid, personFromRovemark: async () => ({ uid: jar.uid }) }))
// React's cache memoizes per request; here every call is its own request unless the test says otherwise
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T extends (...a: never[]) => unknown>(f: T) => { let v: unknown; let set = false; return ((...a: never[]) => (set ? v : ((set = true), (v = f(...a))))) as T } }))

import { OWN_COMMUNITIES, isSignable, parseSignedReads } from '@/lib/person/signable'

const ORION = 'rvr_ORION00000000000000000'
const LIA = 'rvr_LIA0000000000000000000'
const C = `ob_${'C'.repeat(43)}`
const SIG = 'a'.repeat(86)
const NOW = 2_000_000_000

beforeEach(() => {
  jar.reads = []
  jar.uid = ORION
  vi.resetModules()
})

const load = () => import('@/lib/person/signed-reads')

describe('what may be signed', () => {
  it('a community, its lists, a topic, its replies, and the own list of communities; nothing else', () => {
    for (const p of [`/v1/comunidades/${C}`, `/v1/comunidades/${C}/membros`, `/v1/comunidades/${C}/topicos?ordem=recentes`, `/v1/topicos/${C}`, `/v1/topicos/${C}/respostas?ordem=antigas&limite=50`, `/v1/objetos/${C}`, `/v1/rovers/${ORION}/comunidades`])
      expect(isSignable(p), p).toBe(true)
    for (const p of [`/v1/rovers/${ORION}/conversas?estado=todas&limite=50`, `/v1/comunidades/${C}/pedidos`, `/v1/comunidades/${C}/../x`, '/v1/inicio', `/v1/comunidades/${C}/topicos?x=<script>`, `/v1/rovers/${ORION}/notificacoes`])
      expect(isSignable(p), p).toBe(false)
    expect(OWN_COMMUNITIES.exec(`/v1/rovers/${LIA}/comunidades`)?.[1]).toBe(LIA)
  })

  it('validates a limited batch of fresh, distinct, exact paths and complete signatures', () => {
    const path = `/v1/comunidades/${C}`
    expect(parseSignedReads({ u: 'eve', r: [[path, NOW, SIG]] }, NOW)).toBeNull()
    expect(parseSignedReads({ u: ORION, r: [[path, NOW, SIG], ['/v1/inicio', NOW, SIG]] }, NOW)).toBeNull()
    expect(parseSignedReads({ u: ORION, r: [[path, NOW, SIG], [path, NOW, SIG]] }, NOW)).toBeNull()
    expect(parseSignedReads({ u: ORION, r: [[path, NOW - 100, SIG]] }, NOW)).toBeNull()
    expect(parseSignedReads({ u: ORION, r: [[path, NOW + 16, SIG]] }, NOW)).toBeNull()
    expect(parseSignedReads({ u: ORION, r: [[path, NOW, 'short']] }, NOW)).toBeNull()
    expect(parseSignedReads({ u: ORION, r: [[path, NOW, SIG]] }, NOW)?.r).toEqual([[path, NOW, SIG]])
  })
})

describe('the server', () => {
  it('sends the credential only for its exact path, only while fresh, only for the signed-in person', async () => {
    const { credentialForRead } = await load()
    jar.reads = [{ path: `/v1/comunidades/${C}`, until: NOW + 100, auth: `Rover-Assinatura uid=${ORION}, t=${NOW}, a=${SIG}` }]
    expect(await credentialForRead('GET', `/v1/comunidades/${C}`, NOW + 30)).toBe(`Rover-Assinatura uid=${ORION}, t=${NOW}, a=${SIG}`)
    expect(await credentialForRead('GET', `/v1/comunidades/${C}/membros`, NOW + 30)).toBeNull()
    expect(await credentialForRead('POST', `/v1/comunidades/${C}`, NOW + 30)).toBeNull()
    expect(await credentialForRead('GET', `/v1/comunidades/${C}`, NOW + 111)).toBeNull()
  })

  it('a credential in the vault is not sent when the session is unavailable', async () => {
    jar.uid = null
    jar.reads = [{ path: `/v1/comunidades/${C}`, until: NOW + 100, auth: `Rover-Assinatura uid=${ORION}, t=${NOW}, a=${SIG}` }]
    expect(await (await load()).credentialForRead('GET', `/v1/comunidades/${C}`, NOW)).toBeNull()
  })

  it('asks the browser to sign what failed without a credential, and her own list, never somebody else\'s', async () => {
    const m = await load()
    m.noteUnsignedRead(`/v1/comunidades/${C}`, false)
    m.noteUnsignedRead(`/v1/comunidades/${C}/membros`, true)
    m.noteUnsignedRead(`/v1/rovers/${ORION}/comunidades`, true)
    m.noteUnsignedRead(`/v1/rovers/${LIA}/comunidades`, true)
    m.noteUnsignedRead('/v1/inicio', false)
    expect((await m.pendingSignedReads()).sort()).toEqual([`/v1/comunidades/${C}`, `/v1/rovers/${ORION}/comunidades`].sort())
  })

  it('waits for the reads still running before answering', async () => {
    const m = await load()
    let done!: () => void
    const read = m.trackRead(new Promise<void>((ok) => (done = ok)).then(() => m.noteUnsignedRead(`/v1/topicos/${C}`, false)))
    const pending = m.pendingSignedReads()
    done()
    await read
    expect(await pending).toEqual([`/v1/topicos/${C}`])
  })

  it('the "not found" page asks for the first read of its address, the same for any signed-in person, once', async () => {
    const m = await load()
    expect(await m.notFoundReads(`/pt/comunidades/${C}`, NOW)).toEqual([`/v1/comunidades/${C}`])
    expect(await m.notFoundReads(`/ar/comunidades/${C}/membros`, NOW)).toEqual([`/v1/comunidades/${C}`])
    expect(await m.notFoundReads(`/pt/t/${C}`, NOW)).toEqual([`/v1/topicos/${C}`])
    expect(await m.notFoundReads('/pt/r/orion', NOW)).toEqual([])
    jar.reads = [{ path: `/v1/comunidades/${C}`, until: NOW + 100, auth: `Rover-Assinatura uid=${ORION}, t=${NOW}, a=${SIG}` }]
    // already read with a fresh credential: "not found" is the answer, no second try
    expect(await m.notFoundReads(`/pt/comunidades/${C}`, NOW + 10)).toEqual([])
    expect(await m.notFoundReads(`/pt/comunidades/${C}`, NOW + 200)).toEqual([`/v1/comunidades/${C}`])
  })

  it('a denial suppresses the retry without forwarding a credential', async () => {
    const read = `/v1/comunidades/${C}`
    jar.reads = [{ path: read, until: NOW + 10 }]
    const m = await load()
    m.noteUnsignedRead(read, false)
    expect(await m.credentialForRead('GET', read, NOW)).toBeNull()
    expect(await m.pendingSignedReads(NOW)).toEqual([])
    expect(await m.notFoundReads(`/pt/comunidades/${C}`, NOW)).toEqual([])
    expect(await m.notFoundReads(`/pt/comunidades/${C}`, NOW + 10)).toEqual([read])
  })

  it('a visitor is never asked to sign anything', async () => {
    jar.uid = null
    const m = await load()
    m.noteUnsignedRead(`/v1/comunidades/${C}`, false)
    expect(await m.pendingSignedReads()).toEqual([])
    expect(await m.notFoundReads(`/pt/comunidades/${C}`)).toEqual([])
  })
})

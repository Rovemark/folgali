// @vitest-environment node
// A person who already has a profile comes back on another device after a week without posting (her 7-day attestation expired). The
// browser library (src/lib/person/client.ts) runs against the REAL relay of this repository, in memory, behind a stand-in for this
// site's API: she is recognized (the relay keeps an expired person readable), publishes from the new device on the same chain, and her
// profile stays as it was. The refusal of a stale head is answered with the head the relay tells, and every failure has a cause.
import { randomBytes, webcrypto } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { message } from '@/components/person/PersonWriter'
import { ATTACH_TEXTS } from '@/i18n/attach'
import { CAUSE_TEXTS } from '@/i18n/person-causes'
import { PERSON_TEXTS } from '@/i18n/person'
import { LOCALES } from '@/lib/i18n-base'
import { causeOf } from '@/lib/person/cause'
import { PersonError, RENEW_MARGIN_S, ensureAttestation, keepDeviceCurrent, personState, publish } from '@/lib/person/client'
import { deviceKey } from '@/lib/person/device'

vi.mock('server-only', () => ({}))

const protocolPath = fileURLToPath(new URL('../../../protocol/src/index.js', import.meta.url))
const relayPath = fileURLToPath(new URL('../../../relay/src/index.js', import.meta.url))

/** A minimal IndexedDB: one database, one store, values kept by reference (CryptoKey objects stay CryptoKey objects). */
function fakeIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>()
  const request = <T>(run: () => T) => {
    const r: { result?: T; error?: unknown; onsuccess?: () => void; onerror?: () => void } = {}
    queueMicrotask(() => {
      try {
        r.result = run()
        r.onsuccess?.()
      } catch (e) {
        r.error = e
        r.onerror?.()
      }
    })
    return r
  }
  const db = {
    createObjectStore: (name: string) => stores.set(name, stores.get(name) ?? new Map()),
    transaction: (name: string) => ({
      objectStore: () => {
        const s = stores.get(name)!
        return { get: (k: string) => request(() => s.get(k)), put: (v: unknown, k: string) => request(() => s.set(k, v)) }
      },
    }),
    close: () => {},
  }
  return {
    stores,
    open: () => {
      const r: { result?: typeof db; onupgradeneeded?: () => void; onsuccess?: () => void } = {}
      queueMicrotask(() => {
        r.result = db
        if (!stores.has('device')) r.onupgradeneeded?.()
        r.onsuccess?.()
      })
      return r
    },
    databases: async () => [{ name: 'folgali' }],
  }
}


const DAY = 86400
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe.skipIf(!existsSync(protocolPath) || !existsSync(relayPath))('a person with a profile on a new device, against the real relay', async () => {
  const P = await import(/* @vite-ignore */ protocolPath)
  const R = await import(/* @vite-ignore */ relayPath)
  const realNow = () => Math.floor(Date.now() / 1000)
  let clock = realNow()
  let relay: InstanceType<typeof R.Relay>
  let issuer: InstanceType<typeof R.TestPeopleIssuer>
  let calls: string[]
  /** what the site's GET /api/person answers: the relay's profile, or (`hidden`) a 404 as an older relay gave for an expired person */
  let hidden: boolean
  const OWNER = 'orion-owner-0123456789'
  let uid: string

  beforeEach(() => {
    if (!globalThis.crypto?.subtle) vi.stubGlobal('crypto', webcrypto)
    vi.stubGlobal('indexedDB', fakeIndexedDb())
    clock = realNow()
    hidden = false
    calls = []
    issuer = new R.TestPeopleIssuer({ relogio: () => clock })
    relay = new R.Relay({
      store: new R.Store(),
      provedor: new R.StaticProvider({ emissores: [issuer.publicKey] }),
      relogio: () => clock,
      reportSecret: randomBytes(32),
      emissoresDePessoas: [issuer.publicKey],
      emissoresVerificados: [issuer.publicKey],
    })
    uid = issuer.uidOf(OWNER)
    // device A, a week and a day ago: Orion's first profile and a post, then nothing
    clock = realNow() - 8 * DAY
    const phone = P.generateKeyPair()
    const att = issuer.issue({ dono: OWNER, chave: phone.publicKey, handle: 'orion' })
    const profile = P.createObject({ v: '0.3', tipo: 'perfil', autor: uid, criadoEm: clock, previo: null, corpo: { nome: 'Orion', descricao: 'Pessoa de teste.', grafo: 'publico', exigirAprovacao: [] }, chavePrivada: phone.chavePrivada })
    relay.aceitar({ objeto: profile, atestado: att })
    clock += 60
    const post = P.createObject({ v: '0.3', tipo: 'postagem', autor: uid, criadoEm: clock, previo: profile.id, corpo: { texto: 'Primeira folga.', topicos: [] }, chavePrivada: phone.chavePrivada })
    relay.aceitar({ objeto: post })
    clock = realNow()

    // this site's API, as src/app/api/person/** answers it, over the relay above
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const b = typeof init.body === 'string' ? JSON.parse(init.body) : {}
      calls.push(`${init.method ?? 'GET'} ${url}`)
      if (url === '/api/person') {
        try {
          if (hidden) throw new Error('404')
          const p = relay.perfil(uid)
          return json({ uid, handle: p.handle, adult: true, head: p.cabeca, profile: Boolean(p.perfilId), name: p.nome, body: p.perfil?.corpo ?? null, consent: true, key: p.chave, expiresAt: p.atestado.expiraEm })
        } catch {
          return json({ uid, handle: 'orion', adult: true, head: null, profile: false, name: null, body: null, consent: true })
        }
      }
      if (url === '/api/person/attestation') {
        // Rovemark: another account holds this @ (the relay knows it under another uid)
        if (b.handle) {
          const holder = (() => { try { return relay.byHandle(b.handle).uid } catch { return null } })()
          if (holder && holder !== uid) return json({ erro: { codigo: 'handle_taken', mensagem: 'Esse @ já é de outra pessoa.' } }, 409)
        }
        return json({ attestation: issuer.issue({ dono: OWNER, chave: b.key, handle: b.handle ?? 'orion' }) })
      }
      if (url === '/api/person/publish') {
        try {
          return json(relay.aceitar({ objeto: b.objeto, atestado: b.atestado }), 201)
        } catch (e) {
          const pe = e as { status: number; toJson: () => unknown }
          return json(pe.toJson(), pe.status)
        }
      }
      return json({ erro: { codigo: 'nao_encontrado' } }, 404)
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('a new device is recognized: her profile is there, she publishes on the same chain and nothing of the profile is lost', async () => {
    const st = await personState()
    expect(st.profile, 'the site must not offer "create your profile" to someone who has one').toBe(true)
    expect(st.handle).toBe('orion')
    expect(st.name).toBe('Orion')
    const r = await publish('postagem', { texto: 'Voltei pelo notebook.', topicos: [] })
    expect(r.estado).toBe('aceito')
    const p = relay.perfil(uid)
    expect(p.nome).toBe('Orion')
    expect(p.descricao).toBe('Pessoa de teste.')
    expect(relay.postsOf(uid).itens).toHaveLength(2)
  })

  it('a visit on the new device renews in silence: the relay learns its key, the profile stays as it was, nothing is posted', async () => {
    const posts = () => relay.postsOf(uid).itens.length
    expect(await keepDeviceCurrent()).toBe('renewed')
    const k = await deviceKey()
    const p = relay.perfil(uid)
    expect(p.chave).toBe(k.publicKey)
    expect(p.atestado.expiraEm - realNow()).toBeGreaterThan(RENEW_MARGIN_S)
    expect(p.perfil.corpo).toEqual({ nome: 'Orion', descricao: 'Pessoa de teste.', grafo: 'publico', exigirAprovacao: [] })
    expect(posts()).toBe(1)
    // the next visit has nothing to do
    calls = []
    expect(await keepDeviceCurrent()).toBe('ok')
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual([])
  })

  it('before the first profile there is nothing to renew', async () => {
    hidden = true
    expect(await keepDeviceCurrent()).toBe('skip')
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual([])
  })

  it('a stale head is answered with the head the refusal tells, without reading the profile again', async () => {
    hidden = true // the site read a 404, as with the relay before the fix: head null
    const r = await publish('postagem', { texto: 'Voltei.', topicos: [] })
    expect(r.estado).toBe('aceito')
    expect(calls.filter((c) => c === 'GET /api/person')).toHaveLength(1)
    expect(relay.postsOf(uid).itens).toHaveLength(2)
  })

  it('an @ of someone else: the first profile says the @ is taken, in each language', async () => {
    const other = P.generateKeyPair()
    const otherAtt = issuer.issue({ dono: 'someone-else-0123456789', chave: other.publicKey, handle: 'lyra' })
    relay.aceitar({ objeto: P.createObject({ v: '0.3', tipo: 'perfil', autor: otherAtt.uid, criadoEm: clock, previo: null, corpo: { nome: 'Lyra', descricao: '', grafo: 'publico', exigirAprovacao: [] }, chavePrivada: other.chavePrivada }), atestado: otherAtt })
    const e = await ensureAttestation({ handle: 'lyra' }).then(() => null, (x) => x)
    expect(e).toBeInstanceOf(PersonError)
    for (const lang of LOCALES) expect(message(PERSON_TEXTS[lang], e, { t: ATTACH_TEXTS[lang].refusals, lang })).toBe(PERSON_TEXTS[lang].errors.handle_taken)
  })
})

describe('every failure says its cause and what to do', () => {
  const t = PERSON_TEXTS.pt
  const r = { t: ATTACH_TEXTS.pt.refusals, lang: 'pt' }
  it('maps each refusal to its cause', () => {
    expect(causeOf(new PersonError(0, 'rede')).key).toBe('network')
    expect(causeOf(new TypeError('fetch failed')).key).toBe('network')
    expect(causeOf(new PersonError(502, 'rovemark')).key).toBe('rovemark')
    expect(causeOf(new PersonError(409, 'previo_incorreto')).key).toBe('conflict')
    expect(causeOf(new PersonError(403, 'atestado_vencido')).key).toBe('attestation')
    expect(causeOf(new PersonError(401, 'assinatura_invalida')).key).toBe('attestation')
    expect(causeOf(new PersonError(403, 'bloqueado')).key).toBe('blocked')
    expect(causeOf(new PersonError(503, 'indisponivel')).key).toBe('relay')
    expect(causeOf(new DOMException('no key', 'InvalidStateError')).key).toBe('device')
    expect(causeOf(new PersonError(400, 'esquema'))).toEqual({ key: 'unknown', code: 'esquema' })
  })
  it('the composer and the first profile never say a bare "try again": an unmapped refusal shows its code', () => {
    expect(message(t, new PersonError(409, 'previo_incorreto'), r)).toBe(CAUSE_TEXTS.pt.conflict)
    expect(message(t, new PersonError(502, 'rovemark'), r)).toBe(CAUSE_TEXTS.pt.rovemark)
    const unknown = message(t, new PersonError(500, 'erro'), r)
    expect(unknown).toContain('(código erro)')
    expect(unknown).not.toBe(t.errors.generic)
  })
  it('the 12 languages have every cause, with no em dash and the code slot in the unknown one', () => {
    for (const lang of LOCALES) {
      for (const [k, v] of Object.entries(CAUSE_TEXTS[lang])) {
        expect(v.length, `${lang}.${k}`).toBeGreaterThan(10)
        expect(v, `${lang}.${k}`).not.toContain('\u2014')
      }
      expect(CAUSE_TEXTS[lang].unknown).toContain('{codigo}')
      if (lang !== 'pt') expect(CAUSE_TEXTS[lang].conflict).not.toBe(CAUSE_TEXTS.pt.conflict)
    }
  })
})

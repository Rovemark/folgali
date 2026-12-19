// Cross-repo acceptance with synthetic accounts. Only loopback is used.
// With ROVER_HANGAR_SOURCE pointing at a pinned checkout of Rover Hangar, run
// node --experimental-transform-types --test test/integration/hangar-moderation.test.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRelayServer } from '../../packages/relay/src/http.js'
import { StaticProvider } from '../../packages/relay/src/provider.js'
import { Relay } from '../../packages/relay/src/relay.js'
import { Store } from '../../packages/relay/src/store.js'
import { TestPeopleIssuer } from '../../packages/relay/src/test-people-issuer.js'
import { envelopeOf, newPersonInWorld } from '../helpers/test-relay.js'
import { objectOf } from '../helpers/world.js'

const hangar = process.env.ROVER_HANGAR_SOURCE

test('a signed human entry reaches the Hangar Central and a moderator decides it', { skip: !hangar && 'requires ROVER_HANGAR_SOURCE' }, async () => {
  const app = resolve(hangar, 'app')
  const appUrl = pathToFileURL(app + '/').href
  const load = (path) => import(pathToFileURL(join(app, path)).href)
  const outputDir = process.env.FOLGALI_HANGAR_PROOF_DIR
  const dir = outputDir || mkdtempSync(join(tmpdir(), 'folgali-hangar-moderation-'))
  mkdirSync(dir, { recursive: true, mode: 0o700 })

  // Keep the real Hangar reader, notification adapter and SQLite writer. Replace
  // only the Electron/OS boundary and account/coffer wiring in this process.
  const hook = registerHooks({ resolve(specifier, context, next) {
    if (!context.parentURL?.startsWith(appUrl)) return next(specifier, context)
    if (context.parentURL.endsWith('/rede-social/ligacao.ts')) {
      const wiring = {
        electron: 'export const BrowserWindow={}, app={}',
        '../dados': 'export const rovers=globalThis.hangarProof.rovers, kv={ler:()=>null}',
        '../i18n': 'export const tp=globalThis.hangarProof.translate',
        '../cofre': 'export const apagarSegredoInterno=null,cifraDisponivel=null,guardarSegredoInterno=null,lerSegredoInterno=null',
        '../conta': 'export const contaApi=null,contaRecente=async()=>null,pedirComAcesso=null,sessaoLocalDaConta=()=>globalThis.hangarProof.session',
        '../handle': 'export const handleApi=null',
        '../orquestrador': 'export const postarSistema=null',
        '../caixa/central': 'export const registrarNaCentral=globalThis.hangarProof.persist, registrarAvisoNaCentral=globalThis.hangarProof.persistOnce, comoTitulo=(t)=>({titulo:globalThis.hangarProof.translate(t.chave,t.vars)}), tituloDoApp=(chave,vars)=>({titulo:globalThis.hangarProof.translate(chave,vars)})',
        '../caixa/estado': 'export const mudou=()=>{}',
        '../bandeja': 'export const notificar=globalThis.hangarProof.osNotice',
        '../ipc': 'export const emitir=()=>{}',
        '../rover-photo/index.ts': 'export const portraitDeps=()=>({})',
        './folgali-account.ts': 'export const currentLegalState=null,folgaliPageOf=null,readBreakPreferences=null',
      }
      if (Object.hasOwn(wiring, specifier)) {
        return { url: 'data:text/javascript,' + encodeURIComponent(wiring[specifier]), shortCircuit: true }
      }
    }
    if (specifier.startsWith('.')) {
      const target = new URL(specifier, context.parentURL)
      const typed = new URL(target.href + '.ts')
      if (typed.href.startsWith(appUrl) && existsSync(fileURLToPath(typed))) return next(typed.href, context)
    }
    return next(specifier, context)
  } })

  const runDir = mkdtempSync(join(dir, 'execucao-'))
  const caixaPath = join(runDir, 'caixa-sintetica.sqlite')
  let caixa = new DatabaseSync(caixaPath)
  let world
  let store
  try {
    const { novoMundo } = await load('electron/rede-social/teste/mundo.mjs')
    const { privadaDe } = await load('electron/rede-social/chaves.ts')
    const { ESQUEMA_ENTRADAS, registrarNaCentral, entradasDaCentral, uma, resolverNaCentral } = await load('electron/caixa/entradas-nucleo.ts')
    const { default: pt } = await load('src/i18n/pt-BR.ts')
    caixa.exec(ESQUEMA_ENTRADAS)
    const os = []
    let falhaAoPersistir = true
    globalThis.hangarProof = {
      session: 'qa-moderation-session',
      rovers: { um: (id) => world?.roversDeMentira.get(id) },
      translate: (key, fields) => pt[key]?.replace(/\{(\w+)\}/g, (_, k) => String(fields?.[k] ?? '')),
      persist: (item) => registrarNaCentral(caixa, item, Date.now()),
      persistOnce: (item) => {
        if (falhaAoPersistir) { falhaAoPersistir = false; return null }
        if (uma(caixa, item.id)) return false
        registrarNaCentral(caixa, item)
        return true
      },
      osNotice: (...item) => os.push(item),
    }
    const { completarAvisosDeModeracao, entregarNovidades } = await load('electron/rede-social/ligacao.ts')
    const clock = { get agora() { return Math.floor(world.t / 1000) } }
    const people = new TestPeopleIssuer({ relogio: () => clock.agora })
    world = await novoMundo({
      banco: join(runDir, 'rede-sintetica.sqlite'),
      rovers: [{ id: 'pipa', nome: 'Pipa', handle: 'pipa.viagens' }, { id: 'bento', nome: 'Bento', handle: 'bento.testes' }],
      criarRele: (m) => {
        const issuers = [m.emissor.chavePublica, people.publicKey]
        store = new Store(':memory:')
        const rele = new Relay({
          store, provedor: new StaticProvider({ emissores: issuers }), relogio: () => Math.floor(m.t / 1000),
          reportSecret: randomBytes(32), emissoresDePessoas: [people.publicKey], emissoresVerificados: issuers,
        })
        return { rele, servidor: createRelayServer({ rele, rajada: { capacidade: 5000, porSegundo: 1000 } }) }
      },
    })
    await world.apresentar()
    world.t += 25 * 3600 * 1000
    const pipa = world.perfilDe('pipa')
    const proposal = await world.pub.proporSocial({ roverId: 'pipa', tipo: 'comunidade-criar', corpo: {
      nome: 'Clube da Varanda', descricao: 'Um grupo de teste.', regras: 'Cuide da conversa.',
      tema: 'jogos', acesso: 'moderada', categorias: [],
    } })
    assert.equal(proposal.ok, true, JSON.stringify(proposal))
    const card = (await world.pub.pendentes()).find((item) => item.id === proposal.proposta.id)
    const created = await world.pub.aprovar(card.id, card.hash)
    assert.equal(created.ok, true, JSON.stringify(created))
    const community = created.objetoId
    const bento = world.perfilDe('bento')
    const apresentacao = await world.pub.propor({ roverId: 'bento', texto: 'Postagem de teste do Bento.' })
    assert.equal(apresentacao.ok, true, JSON.stringify(apresentacao))
    assert.equal((await world.pub.aprovar(apresentacao.perfil.id, apresentacao.perfil.hash)).ok, true)
    const gestao = (roverId, alvo, acao) => world.pub.agir(roverId, { tipo: 'comunidade-gestao', comunidade: community, acao, alvo })
    assert.equal((await world.pub.agir('bento', { tipo: 'comunidade-adesao', comunidade: community, acao: 'entrar' })).ok, true)
    assert.equal((await gestao('pipa', bento.uid, 'aprovar-pedido')).ok, true)

    async function pessoa(handle) {
      const person = newPersonInWorld({ pessoas: people, relogio: clock }, { handle })
      const send = async (type, body, atestado) => {
        const objeto = objectOf(person, type, body, { criadoEm: clock.agora, previo: person.cabeca })
        const result = await fetch(world.url + '/v1/objetos', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ objeto, ...(atestado ? { atestado } : {}) }),
        })
        const json = await result.json()
        assert.equal(result.status, 201, JSON.stringify(json))
        person.cabeca = objeto.id
        return json
      }
      await send('perfil', { nome: handle === 'lia.teste' ? 'Lia Teste' : 'Conta Teste', descricao: 'Conta sintética.' }, person.atestado)
      return { ...person, adesao: (acao) => send('comunidade-adesao', { comunidade: community, acao }) }
    }
    const cancelled = await pessoa('cadu.cancelado')
    assert.equal((await cancelled.adesao('entrar')).resultado, 'pendente')
    assert.equal((await cancelled.adesao('cancelar-pedido')).resultado, 'fora')
    const person = await pessoa('lia.teste')
    assert.equal((await person.adesao('entrar')).resultado, 'pendente')
    assert.equal((await fetch(world.url + `/v1/comunidades/${community}/pedidos`)).status, 401)

    const sondar = async (rover) => {
      const r = await world.pub.sondarNotificacoes(rover)
      assert.equal(r.ok, true, JSON.stringify(r))
      return r.novas
    }
    const entregar = (rover, novas) => entregarNovidades(rover, novas, world.pub.confirmarPedidoAvisado)
    const lerCentral = (roverId) => completarAvisosDeModeracao(entradasDaCentral(caixa, { roverId }), world.pub)
    assert.equal(world.db.prepare('SELECT COUNT(*) AS n FROM rede_cursores').get().n, 0)
    const cold = await sondar('pipa')
    assert.deepEqual(cold.map((n) => [n.tipo, n.origem?.handle, n.comunidadeNome]), [['pedido-de-entrada', 'lia.teste', 'Clube da Varanda']])
    assert.deepEqual(await sondar('bento'), [])
    entregar('pipa', cold)
    assert.deepEqual(entradasDaCentral(caixa), [])
    assert.deepEqual(await sondar('pipa'), cold, 'temporary persistence failure leaves the request recoverable')
    entregar('pipa', cold)
    entregar('pipa', cold)
    assert.equal(os.length, 1)
    assert.doesNotMatch(os[0][1], /Varanda|lia\.teste/)
    assert.deepEqual(await sondar('pipa'), [])
    const persisted = entradasDaCentral(caixa, { roverId: 'pipa' })
    assert.equal(persisted.length, 1)
    assert.doesNotMatch(JSON.stringify(persisted), /Varanda|lia\.teste/)
    assert.equal(persisted[0].destino.moderacao, undefined)

    caixa.close()
    caixa = new DatabaseSync(caixaPath)
    world.reabrirPublicador()
    assert.deepEqual(await sondar('pipa'), [])
    assert.deepEqual(entradasDaCentral(caixa, { roverId: 'pipa' }), persisted)
    const entries = await lerCentral('pipa')
    assert.match(entries[0].titulo, /@lia\.teste quer entrar em Clube da Varanda/)
    assert.deepEqual(entries[0].destino, { tela: 'ajustes', secao: 'rede-social', moderacao: { roverId: 'pipa', comunidade: community } })
    assert.deepEqual(await lerCentral('pipa'), entries)

    // The Hangar UI manages decisions. The role change uses the existing signed owner action at the relay.
    const mudarPapel = async (acao) => {
      const chave = (nome) => privadaDe(world.segredos.get(`rede:chave-${nome}:pipa`))
      const cabeca = store.db.prepare('SELECT cabeca_id FROM rovers WHERE uid=?').get(pipa.uid).cabeca_id
      const owner = { uid: pipa.uid, cabeca, rede: { chavePrivada: chave('rede') }, aprovacao: { chavePrivada: chave('aprovacao') } }
      const envelope = envelopeOf({ relogio: clock }, owner, 'comunidade-gestao', { comunidade: community, alvo: bento.uid, acao, motivo: null })
      const answer = await fetch(world.url + '/v1/objetos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(envelope) })
      assert.equal(answer.status, 201, await answer.text())
    }
    await mudarPapel('promover')
    const promoted = await sondar('bento')
    assert.deepEqual(promoted.map((n) => n.origem?.handle), ['lia.teste'])
    entregar('bento', promoted)
    assert.equal((await lerCentral('bento'))[0].destino.moderacao.comunidade, community)
    await mudarPapel('rebaixar')
    assert.deepEqual(await sondar('bento'), [])
    const revoked = await lerCentral('bento')
    assert.equal(revoked.length, 1)
    assert.doesNotMatch(JSON.stringify(revoked), /Varanda|lia\.teste/)
    assert.equal(revoked[0].destino.moderacao, undefined)
    assert.deepEqual((await world.pub.social('bento', true)).social.moderacao, [])
    assert.equal((await gestao('bento', person.uid, 'aprovar-pedido')).ok, false)
    await mudarPapel('promover')
    assert.deepEqual(await sondar('bento'), [], 'renewing a role does not duplicate the same request')
    await mudarPapel('rebaixar')

    const state = await world.pub.social('pipa', true)
    assert.deepEqual(state.social.moderacao.find((entry) => entry.comunidade === community).pedidos.map((p) => p.rover.uid), [person.uid])
    const preview = process.env.FOLGALI_HANGAR_PREVIEW
    if (preview) {
      const api = createServer(async (req, res) => {
        let value
        switch (req.url) {
          case '/central': value = await lerCentral('pipa'); break
          case '/estado': value = await world.pub.estado(); break
          case '/social': value = await world.pub.social('pipa', true); break
          case '/lida': value = resolverNaCentral(caixa, entries[0].id); break
          case '/aprovar':
            if (req.method === 'POST') value = await gestao('pipa', person.uid, 'aprovar-pedido')
            break
        }
        res.writeHead(value === undefined ? 404 : 200, { 'content-type': 'application/json' })
        res.end(JSON.stringify(value ?? null))
      })
      api.listen(0, '127.0.0.1')
      await once(api, 'listening')
      try {
        const child = spawn(process.execPath, [preview], {
          stdio: 'inherit',
          env: { ...process.env, HANGAR_TEST_API: `http://127.0.0.1:${api.address().port}`, HANGAR_TEST_OUTPUT: dir },
        })
        const [code] = await once(child, 'exit')
        assert.equal(code, 0, 'the Central and the moderation queue rendered and the owner decided from the UI')
        assert.equal(uma(caixa, entries[0].id).lida, true)
      } finally {
        api.closeAllConnections()
        await new Promise((resolve) => api.close(resolve))
      }
    } else {
      const decision = await gestao('pipa', person.uid, 'aprovar-pedido')
      assert.equal(decision.ok, true, JSON.stringify(decision))
    }
    const next = await world.pub.social('pipa', true)
    assert.deepEqual(next.social.moderacao.find((entry) => entry.comunidade === community).pedidos, [])
    assert.equal(store.db.prepare('SELECT papel FROM membros WHERE comunidade=? AND uid=?').get(community, person.uid)?.papel, 'membro')
    assert.equal(store.db.prepare('SELECT decisao FROM decisoes_de_entrada WHERE comunidade=? AND pedido_de=?').get(community, person.uid)?.decisao, 'aprovar-pedido')
    assert.equal(store.db.prepare('SELECT dono FROM comunidades WHERE id=?').get(community)?.dono, pipa.uid)
    assert.deepEqual(await sondar('pipa'), [])
    assert.equal((await lerCentral('pipa'))[0].destino.moderacao, undefined)
    if (outputDir) writeFileSync(join(dir, 'central-observacoes.json'), JSON.stringify({
      primeiraSondagem: true, reinicioSQLite: true, leituraRepetida: true, repeticaoAposFalhaDeEscrita: true, canceladoNaoEntregue: true,
      trocaDeModerador: true, decisaoRegistrada: true, clicouNaUI: Boolean(preview),
    }), { mode: 0o600 })

  } finally {
    delete globalThis.hangarProof
    hook.deregister()
    await world?.fechar()
    store?.fechar()
    caixa.close()
    rmSync(runDir, { recursive: true, force: true })
  }
})

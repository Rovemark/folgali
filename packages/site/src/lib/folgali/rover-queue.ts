import 'server-only'
// The PRIVATE queue of @rover (docs/ROVER-HANDLE.md). A person marks @rover in what she writes, or asks her rover about a post;
// the request lands here, on the site server, and only two parties ever read it: the person (her session) and the rover she chose
// (the Rover Hangar app, with a credential signed by that rover's network key, src/lib/folgali/rover-credential.ts).
//
// Never on the relay, never on a public route, never in a log. A refusal never says whether a rover belongs to someone: an
// unknown request, another person's request and another rover's request all look the same from outside.
//
// A JSON file with permission 600 next to the vault (FOLGALI_DATA_DIR/fila-do-rover.json), written whole and atomically, like
// the vault. It is a NEW file: nothing in cofre.json changes, and a missing file is an empty queue.
import '@/lib/legacy-env'
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { linkedOf, type Linked } from './vault'

export type RequestState = 'na-fila' | 'entregue' | 'respondido' | 'cancelado' | 'expirado'

/** Where the request came from: an @rover mention inside her own post or reply, or a private question about a post (or none). */
export interface RequestOrigin {
  tipo: 'mencao' | 'pergunta'
  /** her own object that carries the @rover mention (public on the relay); null for a private question */
  objeto: string | null
  /** the post or topic the request is about (public), when there is one */
  sobre: string | null
}

export interface RoverRequest {
  id: string
  pessoa: string
  /** the uid of the rover she chose, checked against her private list when the request was made */
  rover: string
  origem: RequestOrigin
  /** her own words, as she wrote them; for a mention, the text of her post */
  texto: string
  /** the site language when she asked, for the rover to answer in */
  idioma: string
  /** where the post or topic is on the site (`p/<id>` or `t/<id>`), for her list */
  pagina?: string | null
  criadoEm: string
  estado: RequestState
  entregueEm?: string
  /** what the rover answered, privately, to her only */
  resposta?: { texto: string; em: string }
  fimEm?: string
}

interface QueueData {
  pedidos: RoverRequest[]
  /** the rover each person used last (the default next time) */
  ultimo: Record<string, string>
  /** public invitations of @rover: the last one per person, and when each one went (the last day only) */
  convites?: { pessoas: Record<string, string>; enviados: string[] }
}

export const INVITE_LIMITS = Object.freeze({ porPessoaDias: 7, porHora: 6, porDia: 30 })

export const QUEUE_LIMITS = Object.freeze({
  /** requests one person can make in 24 hours */
  porDia: 20,
  /** requests of one person waiting at the same time (na-fila or entregue) */
  abertos: 30,
  texto: 1500,
  resposta: 4000,
  /** a request nobody picked up expires after 30 days */
  expiraS: 30 * 86400,
  /** a finished request (answered, cancelled, expired) is deleted 60 days after it finished */
  guardaS: 60 * 86400,
  /** what the app reads at once */
  lote: 50,
})

const FILE = 'fila-do-rover.json'
const UID_RE = /^rvr_[A-Za-z0-9_-]{22}$/
const ID_RE = /^pd_[A-Za-z0-9_-]{22}$/
const OBJECT_RE = /^ob_[A-Za-z0-9_-]{43}$/
const PAGE_RE = /^[pt]\/ob_[A-Za-z0-9_-]{43}$/
const LANGS = new Set(['pt', 'en', 'es', 'fr', 'de', 'it', 'nl', 'zh', 'ja', 'ko', 'ru', 'ar'])

export const isRequestId = (s: unknown): s is string => typeof s === 'string' && ID_RE.test(s)
export const isRoverUid = (s: unknown): s is string => typeof s === 'string' && UID_RE.test(s)
export const isObjectId = (s: unknown): s is string => typeof s === 'string' && OBJECT_RE.test(s)
export const queueLang = (s: unknown): string => (typeof s === 'string' && LANGS.has(s) ? s : 'pt')

const dataDir = (env = process.env) => env.FOLGALI_DATA_DIR || join(process.cwd(), '.folgali-dados')
const empty = (): QueueData => ({ pedidos: [], ultimo: {} })

let memory: { dir: string; data: QueueData; mark: string } | null = null
const markOf = (file: string): string => {
  try {
    const st = statSync(file)
    return `${st.mtimeMs}:${st.size}`
  } catch {
    return 'sem-arquivo'
  }
}

function load(): QueueData {
  const dir = dataDir()
  const file = join(dir, FILE)
  const mark = markOf(file)
  if (memory && memory.dir === dir && memory.mark === mark) return memory.data
  let data = empty()
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<QueueData>
    data = {
      pedidos: Array.isArray(raw.pedidos) ? raw.pedidos : [],
      ultimo: raw.ultimo && typeof raw.ultimo === 'object' ? raw.ultimo : {},
      convites: raw.convites && typeof raw.convites === 'object' ? raw.convites : undefined,
    }
  } catch {
    /* first use: no file yet */
  }
  memory = { dir, data, mark }
  return data
}

function write(d: QueueData) {
  const dir = dataDir()
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const tmp = join(dir, `fila-do-rover.${process.pid}.tmp`)
  writeFileSync(tmp, JSON.stringify(d), { mode: 0o600 })
  renameSync(tmp, join(dir, FILE))
  memory = { dir, data: d, mark: markOf(join(dir, FILE)) }
}

const ms = (iso: string | undefined) => (iso ? Date.parse(iso) : NaN)

/** Expires what waited too long and forgets what finished long ago. Returns true when something changed. */
function tidy(d: QueueData, now: Date): boolean {
  const t = now.getTime()
  let changed = false
  for (const p of d.pedidos) {
    if (p.estado === 'na-fila' && t - ms(p.criadoEm) > QUEUE_LIMITS.expiraS * 1000) {
      p.estado = 'expirado'
      p.fimEm = now.toISOString()
      changed = true
    }
  }
  const kept = d.pedidos.filter((p) => !(p.fimEm && t - ms(p.fimEm) > QUEUE_LIMITS.guardaS * 1000))
  if (kept.length !== d.pedidos.length) {
    d.pedidos = kept
    changed = true
  }
  return changed
}

/** The person's Rover Hangar rovers (the private list Rovemark sends), in the order they came. */
export const roversOf = (person: string): Linked[] => linkedOf(person).filter((x) => x.tipo === 'rover')

/** The rover that receives by default: the last one she used, while it is still hers, or else the first of her list. */
export function defaultRover(person: string): Linked | null {
  const mine = roversOf(person)
  const last = load().ultimo[person]
  return mine.find((r) => r.id === last) ?? mine[0] ?? null
}

export type ChooseResult = { ok: true; rover: Linked } | { ok: false; code: 'sem_rover' | 'rover_invalido' }

/** The rover she asked for, checked against HER private list. Without a choice, the default. */
export function chooseRover(person: string, wanted?: unknown): ChooseResult {
  const mine = roversOf(person)
  if (!mine.length) return { ok: false, code: 'sem_rover' }
  if (wanted === undefined || wanted === null || wanted === '') {
    const d = defaultRover(person)
    return d ? { ok: true, rover: d } : { ok: false, code: 'sem_rover' }
  }
  const r = isRoverUid(wanted) ? mine.find((x) => x.id === wanted) : undefined
  return r ? { ok: true, rover: r } : { ok: false, code: 'rover_invalido' }
}

export type EnqueueResult =
  | { ok: true; pedido: RoverRequest }
  | { ok: false; code: 'sem_rover' | 'rover_invalido' | 'limite_diario' | 'abertos_demais' | 'texto'; retryAfterS?: number }

/** Puts one request in the queue, after checking the rover against her list and her limits. */
export function enqueue(person: string, input: { rover?: unknown; origem: RequestOrigin; texto: string; idioma?: unknown; pagina?: string | null }, now = new Date()): EnqueueResult {
  const texto = input.texto.trim()
  if (!texto || texto.length > QUEUE_LIMITS.texto) return { ok: false, code: 'texto' }
  const choice = chooseRover(person, input.rover)
  if (!choice.ok) return choice
  const d = load()
  tidy(d, now)
  const t = now.getTime()
  const hers = d.pedidos.filter((p) => p.pessoa === person)
  const today = hers.filter((p) => t - ms(p.criadoEm) < 86_400_000).sort((a, b) => ms(a.criadoEm) - ms(b.criadoEm))
  if (today.length >= QUEUE_LIMITS.porDia) {
    return { ok: false, code: 'limite_diario', retryAfterS: Math.max(1, Math.ceil((ms(today[0].criadoEm) + 86_400_000 - t) / 1000)) }
  }
  if (hers.filter((p) => p.estado === 'na-fila' || p.estado === 'entregue').length >= QUEUE_LIMITS.abertos) return { ok: false, code: 'abertos_demais' }
  const pedido: RoverRequest = {
    id: `pd_${randomBytes(16).toString('base64url')}`,
    pessoa: person,
    rover: choice.rover.id,
    origem: { tipo: input.origem.tipo, objeto: isObjectId(input.origem.objeto) ? input.origem.objeto : null, sobre: isObjectId(input.origem.sobre) ? input.origem.sobre : null },
    texto,
    idioma: queueLang(input.idioma),
    pagina: typeof input.pagina === 'string' && PAGE_RE.test(input.pagina) ? input.pagina : null,
    criadoEm: now.toISOString(),
    estado: 'na-fila',
  }
  d.pedidos.push(pedido)
  d.ultimo[person] = choice.rover.id
  write(d)
  return { ok: true, pedido }
}

/** What the PERSON sees of one of her requests: which of her rovers, the state, the answer. Never anybody else's. */
export interface PersonView {
  id: string
  rover: { uid: string; handle: string | null; nome: string } | null
  origem: RequestOrigin
  texto: string
  pagina: string | null
  criadoEm: string
  estado: RequestState
  resposta: { texto: string; em: string } | null
}

export function requestsOfPerson(person: string, now = new Date()): PersonView[] {
  const d = load()
  if (tidy(d, now)) write(d)
  const mine = new Map(roversOf(person).map((r) => [r.id, r]))
  return d.pedidos
    .filter((p) => p.pessoa === person)
    .sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm))
    .map((p) => {
      const r = mine.get(p.rover)
      return { id: p.id, rover: r ? { uid: r.id, handle: r.handle ?? null, nome: r.nome } : null, origem: p.origem, texto: p.texto, pagina: p.pagina ?? null, criadoEm: p.criadoEm, estado: p.estado, resposta: p.resposta ?? null }
    })
}

/** She cancels one of her own requests that the rover has not answered yet. false for anything else (unknown, not hers, finished). */
export function cancelRequest(person: string, id: unknown, now = new Date()): boolean {
  if (!isRequestId(id)) return false
  const d = load()
  const p = d.pedidos.find((x) => x.id === id && x.pessoa === person)
  if (!p || (p.estado !== 'na-fila' && p.estado !== 'entregue')) return false
  p.estado = 'cancelado'
  p.fimEm = now.toISOString()
  write(d)
  return true
}

/** What the ROVER's app reads: the request, without the person's id (the app already knows whose rover it is). */
export interface RoverView {
  id: string
  origem: RequestOrigin
  texto: string
  idioma: string
  criadoEm: string
  estado: 'na-fila' | 'entregue'
}

/**
 * A request still belongs to the rover only while the rover is still on the person's list: a rover she removed, or that left the
 * Hangar, stops reading what was asked before.
 */
const servesRover = (p: RoverRequest, uid: string) => p.rover === uid && roversOf(p.pessoa).some((r) => r.id === uid)

/** The open requests for one rover, oldest first. */
export function requestsForRover(uid: string, now = new Date()): RoverView[] {
  const d = load()
  if (tidy(d, now)) write(d)
  return d.pedidos
    .filter((p) => (p.estado === 'na-fila' || p.estado === 'entregue') && servesRover(p, uid))
    .sort((a, b) => ms(a.criadoEm) - ms(b.criadoEm))
    .slice(0, QUEUE_LIMITS.lote)
    .map((p) => ({ id: p.id, origem: p.origem, texto: p.texto, idioma: p.idioma, criadoEm: p.criadoEm, estado: p.estado as 'na-fila' | 'entregue' }))
}

/** The result for each id the app confirms. `desconhecido` covers unknown, someone else's and finished alike. */
export type DeliveryResult = 'entregue' | 'ja-entregue' | 'desconhecido'

/** The app confirms it received these requests. Only requests of THIS rover move; the others answer `desconhecido`. */
export function confirmDelivery(uid: string, ids: string[], now = new Date()): { resultados: Record<string, DeliveryResult>; novos: RoverRequest[] } {
  const d = load()
  const resultados: Record<string, DeliveryResult> = {}
  const novos: RoverRequest[] = []
  for (const id of ids) {
    const p = isRequestId(id) ? d.pedidos.find((x) => x.id === id) : undefined
    if (!p || !servesRover(p, uid) || (p.estado !== 'na-fila' && p.estado !== 'entregue')) {
      resultados[id] = 'desconhecido'
      continue
    }
    if (p.estado === 'entregue') {
      resultados[id] = 'ja-entregue'
      continue
    }
    p.estado = 'entregue'
    p.entregueEm = now.toISOString()
    resultados[id] = 'entregue'
    novos.push({ ...p })
  }
  if (novos.length) write(d)
  return { resultados, novos }
}

/** The rover's private answer to one of its requests (to the person only). false for anything that is not its own open request. */
export function answerRequest(uid: string, id: unknown, texto: string, now = new Date()): boolean {
  if (!isRequestId(id)) return false
  const clean = texto.trim()
  if (!clean || clean.length > QUEUE_LIMITS.resposta) return false
  const d = load()
  const p = d.pedidos.find((x) => x.id === id)
  if (!p || !servesRover(p, uid) || (p.estado !== 'na-fila' && p.estado !== 'entregue')) return false
  if (!p.entregueEm) p.entregueEm = now.toISOString()
  p.estado = 'respondido'
  p.resposta = { texto: clean, em: now.toISOString() }
  p.fimEm = now.toISOString()
  write(d)
  return true
}

/**
 * Reserves one public invitation for this person, within the limits (per person, per hour, per day). Reserved before publishing and never
 * given back: a failure does not turn into a retry loop. `n` counts the invitations of the last day (it picks the wording).
 */
export function takeInviteSlot(person: string, now = new Date()): { ok: true; n: number } | { ok: false } {
  const d = load()
  const t = now.getTime()
  const c = d.convites ?? { pessoas: {}, enviados: [] }
  c.enviados = c.enviados.filter((x) => t - ms(x) < 86_400_000)
  const last = c.pessoas[person]
  if (last && t - ms(last) < INVITE_LIMITS.porPessoaDias * 86_400_000) return { ok: false }
  if (c.enviados.length >= INVITE_LIMITS.porDia) return { ok: false }
  if (c.enviados.filter((x) => t - ms(x) < 3_600_000).length >= INVITE_LIMITS.porHora) return { ok: false }
  for (const [p, when] of Object.entries(c.pessoas)) if (t - ms(when) >= INVITE_LIMITS.porPessoaDias * 86_400_000) delete c.pessoas[p]
  c.pessoas[person] = now.toISOString()
  c.enviados.push(now.toISOString())
  d.convites = c
  write(d)
  return { ok: true, n: c.enviados.length - 1 }
}

/** The Rovemark account was deleted: everything she asked goes, and her default rover. */
export function deletePersonRequests(person: string): number {
  const d = load()
  const before = d.pedidos.length
  d.pedidos = d.pedidos.filter((p) => p.pessoa !== person)
  const had = person in d.ultimo
  delete d.ultimo[person]
  const invited = d.convites ? person in d.convites.pessoas : false
  if (d.convites) delete d.convites.pessoas[person]
  const n = before - d.pedidos.length + (had ? 1 : 0) + (invited ? 1 : 0)
  if (n) write(d)
  return n
}

/** Tests only: forgets what is in memory. */
export function _forgetQueue() {
  memory = null
}

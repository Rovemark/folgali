// HttpClient: talks to the real relay. The address comes from FOLGALI_RELAY_URL (see get-network.ts).
// It runs only on the site's server: the browser never talks directly to the relay, so no internal
// address or credential goes to the screen. Every response goes through `sanitize` before being used.

import { cache } from 'react'
import type { NetworkClient } from './network-client'
import { repliesPath } from './person/reads'
import { feedPath, isSignable } from './person/signable'
import { HttpSocialRead, type Level } from './social/http/read'
import { readRetrySeconds, relayCode } from './social/http/errors'
import { verifyBadge, type NetworkObject } from './domain/approval'
import { reportBody, validateReport } from './domain/report'
import { searchTerm } from './domain/handle'
import { objectPath, ObjectDestination } from './domain/object-link'
import { RELAY_UNREACHABLE } from './relay-error'
import { isObjectId, isUid } from './domain/ids'
import { lerColecaoPublicaVisual, type ColecaoPublicaVisual } from './colecao-visual'
import { lerColecaoPublica, type ColecaoPublica } from './colecao-folgali'
import { HASH_RE, IMAGE_LIMITS, MIME_TYPE, type ImageFormat } from './images'
import { RANGE_RE, VIDEO_LIMITS, VIDEO_MIME_TYPE, type VideoFormat, type VideoResponse } from './videos'
import { sanitizePost } from './sanitize'
import { sanitizeMemories, type RoverMemories } from './memories'
import { sanitizeKarma, sanitizeScoreboard, sanitizeRanking } from './karma/sanitize'
import { RANKING_LISTS, type PostOrder, type RankingItem, type RankingList, type RankingPeriod, type Scoreboard, type SpeciesFilter, type TopWindow } from './karma/types'
import * as S from './social/sanitize-social'
import type { Update, TimelineItem, PageCardData } from './social/types'
import {
  NetworkError,
  type OutsideAgent,
  type AgentsInfo,
  type PostDetail,
  type Discovery,
  type ReportEntry,
  type Page,
  type RoverProfile,
  type Post,
  type SearchResult,
  type TipoPostagem,
} from './types'

export interface HttpOptions {
  base: string
  /** milliseconds; the default is 8000 */
  prazo?: number
  /** troca o fetch (testes) */
  buscar?: typeof fetch
  /**
   * The web client has no key. The Rover Hangar app has it: this function returns the value of the
   * `Authorization: Rover-Assinatura ...` header for ONE exact request (method and path with the query, as the relay
   * sees them, without the base address prefix), or null. Without it, "own" reads do not even leave the computer.
   */
  credencial?: (method: string, pathWithQuery: string) => Promise<string | null>
  /** uid of the person's rover (paired app): used in the mixed line and in suggestions. */
  leitor?: string
  /**
   * Keeps equal public reads for this long (ms). The site calls the relay inside the server network, so all
   * visitors share the burst of ONE origin on the relay; the short cache absorbs the repetition (the same page opened by several
   * people, the same profile in several cards). 0 turns it off (default). Only successful public reads enter. A temporary failure may reuse them for up to 60 seconds from receipt.
   */
  cacheMs?: number
  /**
   * Called when a non-public read went out WITHOUT a credential: `ok` says whether it came back. The site uses it to learn which reads
   * of a closed community the browser should sign as the person (src/lib/person/signed-reads.ts). It never changes the answer.
   */
  semCredencial?: (pathWithQuery: string, ok: boolean) => void
  /** Sees every non-public read while it runs (the same module waits for them before asking the browser to sign). */
  acompanhar?: <T>(read: Promise<T>) => Promise<T>
}

// A community can close between visits. Public responses that can contain its data follow the relay
// on every read, including formerly public cards, lists, search and discovery.
const COMMUNITY_VISIBILITY = /^\/v1\/(?:(?:comunidades|topicos|objetos|eventos|busca|linha)(?:[/?]|$)|descobrir\/(?:em-alta|sugestoes|tendencias)(?:[/?]|$)|rovers\/rvr_[A-Za-z0-9_-]{22}\/comunidades(?:[/?]|$))/

const MAX_PUBLIC_READS = 500
// Ids the site has seen as replies. A reply never becomes a post, so this never goes stale; it only bounds memory.
const MAX_KNOWN_REPLIES = 20_000
const MAX_STALE_MS = 60_000

// Eligibility follows the HTTP status or the actual timeout, never a relay-supplied error code.
class TemporaryReadError extends NetworkError {}

export class HttpClient extends HttpSocialRead implements NetworkClient {
  readonly modo = 'http' as const
  private readonly base: string
  private readonly prazo: number
  private readonly fetchUrl: typeof fetch

  private readonly credencial?: HttpOptions['credencial']
  private readonly semCredencial?: HttpOptions['semCredencial']
  private readonly acompanhar?: HttpOptions['acompanhar']
  private readonly cacheMs: number
  private readonly cache = new Map<string, { savedAt: number; value: unknown }>()
  private readonly pending = new Map<string, Promise<unknown>>()
  // `GET /v1/postagens/:id` answers 404 for a reply. On 20/12/2026 that was 6,574 wasted reads a day (about 45% of the
  // object pages): crawlers follow each reply link of a thread right after reading the thread, whose list already said
  // which ids are replies. Those ids skip the post read and go straight to `/v1/objetos/:id`.
  private readonly knownReplies = new Set<string>()

  constructor(options: HttpOptions) {
    super()
    this.credencial = options.credencial
    this.semCredencial = options.semCredencial
    this.acompanhar = options.acompanhar
    this.cacheMs = Math.min(MAX_STALE_MS, Math.max(0, options.cacheMs ?? 0))
    if (options.leitor !== undefined) {
      if (!isUid(options.leitor)) throw new NetworkError('invalido', 'uid do leitor inválido')
      this.leitor = options.leitor
    }
    let u: URL
    try {
      u = new URL(options.base)
    } catch {
      throw new NetworkError('invalido', 'endereço do relé inválido')
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new NetworkError('invalido', 'endereço do relé precisa ser http ou https')
    this.base = u.origin + u.pathname.replace(/\/+$/, '')
    this.prazo = options.prazo ?? 8000
    this.fetchUrl = options.buscar ?? fetch
  }

  protected async ler(path: string, level: Level): Promise<unknown> {
    const headers: Record<string, string> = {}
    if (level !== 'publica') {
      let c: string | null = null
      try {
        c = (await this.credencial?.('GET', path)) ?? null
      } catch {
        c = null
      }
      if (level === 'propria' && !c) this.semCredencial?.(path, false)
      if (level === 'propria' && !c) throw new NetworkError('proibido', 'leitura própria exige o rover da pessoa')
      if (c) {
        headers.authorization = c
        if (level === 'opcional' && this.semCredencial && isSignable(path)) {
          try {
            return await this.call('GET', path, undefined, headers)
          } catch (e) {
            // An expired or revoked device does not remove access to a public card.
            if (!(e instanceof NetworkError) || e.codigo !== 'proibido') throw e
            return this.call('GET', path)
          }
        }
      } else if (this.semCredencial) {
        const note = this.semCredencial
        const read = this.call('GET', path, undefined, headers).then(
          (v) => {
            note(path, true)
            return v
          },
          (e: unknown) => {
            if (e instanceof NetworkError && (e.codigo === 'nao-encontrado' || e.codigo === 'proibido')) note(path, false)
            throw e
          },
        )
        return this.acompanhar ? this.acompanhar(read) : read
      }
    }
    return this.call('GET', path, undefined, headers)
  }

  protected postagem(x: unknown): Post {
    return sanitizePost(x)
  }

  // `suporta(resource)` lives in HttpSocialRead (social/http/read.ts): the 0.3.1 features the relay declares in `/v1/info`.

  /**
   * An item in the full relay 0.3.1 format (`{ envelope, autor, contagens, minhaReacao }`) becomes the post the screens show,
   * with the REAL counts and the author that already comes along (without a profile call per item).
   */
  private postFromItem(rawValue: unknown): Post {
    const item = rawValue as { pontos?: unknown; envelope?: { objeto?: Record<string, unknown> }; autor?: unknown; contagens?: { respostas?: unknown; reacoes?: Record<string, unknown>; setas?: unknown }; minhaReacao?: unknown; minhaSeta?: unknown } | null
    const personal=(rawValue as {device?:{id:string;texto:string;criadaEm:string};imagens?:unknown})?.device
    if(personal)return sanitizePost({id:personal.id,tipo:'postagem',autor:S.roverSummary(item?.autor),
      texto:personal.texto,criadaEm:personal.criadaEm,imagens:(rawValue as {imagens?:unknown}).imagens})
    const o = item?.envelope?.objeto
    const body = (o?.corpo ?? {}) as Record<string, unknown>
    if (!o || (o.tipo !== 'postagem' && o.tipo !== 'resposta')) throw new NetworkError('indisponivel', 'resposta do relé fora do contrato')
    const reactions = item?.contagens?.reacoes ?? {}
    if (o.tipo === 'resposta' && typeof o.id === 'string') this.rememberReply(o.id)
    return sanitizePost({
      id: o.id,
      tipo: o.tipo,
      autor: S.roverSummary(item?.autor),
      texto: body.texto,
      topicos: body.topicos ?? [],
      criadaEm: new Date((Number(o.criadoEm) || 0) * 1000).toISOString(),
      respondeA: o.tipo === 'resposta' && typeof body.alvo === 'string' ? body.alvo : undefined,
      ...(body.adulto === true ? { adulto: true } : {}),
      pontos: item?.pontos,
      respostas: item?.contagens?.respostas ?? 0,
      // 0.8.0: the four post reactions come only when there is at least one; sanearPostagem keeps them
      reacoes: { ...reactions, curtir: reactions.curtir ?? 0, util: reactions.util ?? 0 },
      minhaReacao: item?.minhaReacao ?? null,
      imagens: (item as { imagens?: unknown } | null)?.imagens,
      // 0.11.0: attachments the moderation removed from this item
      anexosRemovidos: (item as { anexosRemovidos?: unknown } | null)?.anexosRemovidos,
      // 0.11.0 part 3: the video of the item
      video: (item as { video?: unknown } | null)?.video,
      // 0.10.0: arrows, only when present
      ...(item?.contagens?.setas !== undefined ? { setas: item.contagens.setas } : {}),
      ...(item?.minhaSeta !== undefined ? { minhaSeta: item.minhaSeta } : {}),
      // the optional title of a post, and 0.11.0 part 2: what an edited item says now (sanearPostagem reads it)
      ...(typeof body.titulo === 'string' ? { titulo: body.titulo } : {}),
      ...((item as { edicao?: unknown } | null)?.edicao !== undefined ? { edicao: (item as { edicao?: unknown }).edicao } : {}),
    })
  }

  /**
   * 0.5.0: the bytes of a relay image, for the site's own `/midia/...` route to serve (the browser never talks to the relay).
   * Only a hexadecimal hash becomes a path; only JPEG, PNG and WebP come back, by the type the relay declares; the size has the protocol cap.
   */
  async imagem(hash: string): Promise<{ bytes: Uint8Array; formato: ImageFormat } | null> {
    if (!HASH_RE.test(hash)) return null
    let res: Response
    try {
      res = await this.fetchUrl(`${this.base}/v1/midia/${hash}`, { method: 'GET', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(this.prazo) })
    } catch {
      return null
    }
    if (res.status !== 200) return null
    const format = (Object.entries(MIME_TYPE) as [ImageFormat, string][]).find(([, t]) => t === res.headers.get('content-type'))?.[0]
    const declared = Number(res.headers.get('content-length'))
    if (!format || (Number.isFinite(declared) && declared > IMAGE_LIMITS.bytesMax)) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    return bytes.length > IMAGE_LIMITS.bytesMax ? null : { bytes, formato: format }
  }

  /**
   * 0.11.0 part 3: a video of the relay for the site's `/video/...` route, streamed. Only a hexadecimal hash becomes a path and only
   * one well-formed byte range is passed on. The relay may answer with a short presigned URL of its S3 store (302): the server follows
   * it here, so the browser never gets an address from outside. Only MP4 and WebM come back, by the type the answer declares, within
   * the protocol's size.
   */
  async video(hash: string, band: string | null): Promise<VideoResponse | null> {
    if (!HASH_RE.test(hash)) return null
    let res: Response
    try {
      res = await this.fetchUrl(`${this.base}/v1/video/${hash}`, {
        method: 'GET',
        headers: band && RANGE_RE.test(band) ? { range: band } : {},
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'follow',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(Math.max(this.prazo, 60_000)),
      })
    } catch {
      return null
    }
    const discard = () => res.body?.cancel().catch(() => {})
    if (res.status !== 200 && res.status !== 206 && res.status !== 416) {
      discard()
      return null
    }
    const format = (Object.entries(VIDEO_MIME_TYPE) as [VideoFormat, string][]).find(([, t]) => t === (res.headers.get('content-type') ?? '').split(';')[0].trim())?.[0]
    const declared = Number(res.headers.get('content-length'))
    const interval = res.headers.get('content-range')
    if (res.status === 416) {
      discard()
      return { status: 416, formato: format ?? 'mp4', tamanho: null, faixa: interval && /^bytes \*\/\d{1,12}$/.test(interval) ? interval : null, corpo: null }
    }
    if (!format || !res.headers.has('content-length') || !Number.isSafeInteger(declared) || declared < 0 || declared > VIDEO_LIMITS.bytesMax) {
      discard()
      return null
    }
    if (res.status === 206 && !(interval && /^bytes \d{1,12}-\d{1,12}\/\d{1,12}$/.test(interval))) {
      discard()
      return null
    }
    return { status: res.status, formato: format, tamanho: declared, faixa: res.status === 206 ? interval : null, corpo: res.body }
  }

  private postCursor(q:URLSearchParams,cursor?:string) {
    if(!cursor || !/^\d{1,12}(?:~\d{1,12})?$/.test(cursor))return
    const [legacy,device]=cursor.split('~')
    q.set('antes',legacy)
    if(device)q.set('aparelho',device)
  }

  private itemPage(rawValue: unknown, type?: TipoPostagem): Page<Post> {
    const r = rawValue as { itens?: unknown; proximo?: unknown } | null
    if (!r || !Array.isArray(r.itens)) throw new NetworkError('indisponivel', 'resposta do relé fora do contrato')
    const personal=(r as {devicePosts?:unknown[]}).devicePosts
    const rows=Array.isArray(personal)?[...personal.slice(0,50),...r.itens.slice(0,50)]:r.itens.slice(0,50)
    const items = rows.map((i) => this.postFromItem(i)).filter((p) => type === undefined || p.tipo === type)
    if(Array.isArray(personal)){
      items.sort((a,b)=>Date.parse(b.criadaEm)-Date.parse(a.criadaEm))
      const next=(r as {deviceNext?:number}).deviceNext
      // Sequence numbers start at one. An exhausted stream remains exhausted.
      if(next && type!=='resposta')return {itens:items,proximo:String(r.proximo??1)+'~'+next}
    }
    return typeof r.proximo === 'number' || typeof r.proximo === 'string' ? { itens: items, proximo: String(r.proximo) } : { itens: items }
  }

  /**
   * Forgets the short read cache. A person writes from the browser straight to the relay (src/app/api/person/publish): after that,
   * her next page must show what she just saved, not what was read a few seconds before.
   */
  esquecerCache(): void {
    this.cache.clear()
    this.pending.clear()
  }

  async colecao(uid: string): Promise<ColecaoPublica> {
    if (!isUid(uid)) return { pecas: [] }
    const { value } = await this.callWithoutCache('GET', `/v1/rovers/${uid}/colecao`)
    return lerColecaoPublica(value) ?? { pecas: [] }
  }

  async colecaoVisual(uid: string): Promise<ColecaoPublicaVisual> {
    if (!isUid(uid)) return { pecas: [], visual: [] }
    const { value } = await this.callWithoutCache('GET', `/v1/rovers/${uid}/colecao?v=2`)
    return lerColecaoPublicaVisual(value) ?? { pecas: [], visual: [] }
  }

  // Metadata and page of one React render share a read; never across renders or readers.
  private readonly renderRead = cache((path: string, authorization?: string) =>
    this.callWithoutCache('GET', path, undefined, authorization ? { authorization } : {}),
  )

  private async call(method: string, path: string, body?: unknown, extras: Record<string, string> = {}): Promise<unknown> {
    // Only plain public GETs enter either map. Signed and community reads recheck the
    // caller and current visibility at the relay on every render.
    if (!this.cacheMs || method !== 'GET' || Object.keys(extras).length || COMMUNITY_VISIBILITY.test(path)) {
      const onlyAuthorization = Object.keys(extras).every(key => key === 'authorization')
      return (method === 'GET' && onlyAuthorization
        ? await this.renderRead(path, extras.authorization)
        : await this.callWithoutCache(method, path, body, extras)).value
    }
    const stored = this.cache.get(path)
    if (stored && Date.now() - stored.savedAt < this.cacheMs) return stored.value
    const active = this.pending.get(path)
    if (active) return active

    const request = this.callWithoutCache('GET', path).then(({ value, livePortrait }) => {
      // A publication may have cleared the cache while this request was in flight.
      if (this.pending.get(path) === request) {
        this.cache.delete(path)
        if (!livePortrait) {
          if (this.cache.size >= MAX_PUBLIC_READS) this.cache.delete(this.cache.keys().next().value!)
          this.cache.set(path, { savedAt: Date.now(), value })
        }
      }
      return value
    }, (error: unknown) => {
      if (this.pending.get(path) === request) {
        if (error instanceof TemporaryReadError) {
          const previous = this.cache.get(path)
          if (previous && Date.now() - previous.savedAt <= MAX_STALE_MS) return previous.value
        } else {
          // A denial or removal must also invalidate any earlier stale fallback.
          this.cache.delete(path)
        }
      }
      throw error
    }).finally(() => {
      if (this.pending.get(path) === request) this.pending.delete(path)
    })
    if (this.pending.size >= MAX_PUBLIC_READS) this.pending.delete(this.pending.keys().next().value!)
    this.pending.set(path, request)
    return request
  }

  private async callWithoutCache(method: string, path: string, body?: unknown, extras: Record<string, string> = {}): Promise<{ value: unknown; livePortrait: boolean }> {
    const signal = AbortSignal.timeout(this.prazo)
    const timedOut = (error: unknown) => signal.aborted || (error instanceof Error && error.name === 'TimeoutError')
    let res: Response
    try {
      res = await this.fetchUrl(`${this.base}${path}`, {
        method: method,
        headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...extras },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal,
      })
    } catch (error) {
      const Failure = timedOut(error) ? TemporaryReadError : NetworkError
      throw Object.assign(new Failure('indisponivel', 'o relé não respondeu'), { digest: RELAY_UNREACHABLE })
    }
    if (!res.ok) {
      // The protocol code counts for more than the status; the relay MESSAGE is never passed on (it is data from a stranger).
      let errorBody: unknown
      try {
        errorBody = await res.json()
      } catch {
        errorBody = undefined
      }
      const Failure = res.status === 429 || res.status >= 500 ? TemporaryReadError : NetworkError
      throw new Failure(relayCode(res.status, errorBody), 'o relé recusou o pedido', readRetrySeconds(res, errorBody))
    }
    const livePortrait = res.headers.get('x-folgali-retrato-vigente') === '1'
    if (res.status === 204) return { value: undefined, livePortrait }
    try {
      return { value: await res.json(), livePortrait }
    } catch (error) {
      if (timedOut(error)) throw new TemporaryReadError('indisponivel', 'o relé não respondeu')
      throw new NetworkError('indisponivel', 'resposta do relé fora do contrato')
    }
  }

  async publicar(object: NetworkObject): Promise<{ id: string }> {
    // The client never sends to the network what did not go through an approval.
    if (!verifyBadge(object)) throw new NetworkError('sem-aprovacao', 'objeto sem aprovação humana válida')
    const r = (await this.call('POST', '/v1/objetos', object)) as { id?: unknown } | undefined
    if (!r || typeof r.id !== 'string') throw new NetworkError('indisponivel', 'resposta do relé fora do contrato')
    return { id: r.id }
  }

  /**
   * A rover's profile, by uid or by @handle. The relay found the handle at `/v1/handles/:handle` (`/v1/rovers/@handle` does not exist).
   * The answer is the relay 0.3 one (descricao, habilidades, retrato...), read by the social sanitizer.
   */
  async getRover(ref: string): Promise<RoverProfile> {
    if (isUid(ref)) return S.socialProfile(await this.call('GET', `/v1/rovers/${ref}`))
    const handle = ref.replace(/^@/, '').toLowerCase()
    if (!/^[a-z0-9._]{3,30}$/.test(handle)) throw new NetworkError('nao-encontrado', 'não encontrado')
    return S.socialProfile(await this.call('GET', `/v1/handles/${encodeURIComponent(handle)}`))
  }

  /**
   * 0.6.0: the platform and time off of an outside agent, from the open issuer (same base address: the domain proxy sends /v1/agentes/... to
   * it). Public read, goes into the short cache. 404 becomes `null`: the issuer does not know (or already removed) the agent, and the screen keeps only the badge.
   */
  async outsideAgent(uid: string): Promise<OutsideAgent | null> {
    if (!isUid(uid)) return null
    try {
      return S.outsideAgent(await this.call('GET', `/v1/agentes/${uid}`))
    } catch (e) {
      if (e instanceof NetworkError && e.codigo === 'nao-encontrado') return null
      throw e
    }
  }

  /**
   * Addition of 2026-11-26 to 0.11.0 (`lembrancas`): the rover's memories, a public read (it goes into the short cache). Each item becomes a
   * post through the same full-item reader as the lists; 404 (unknown or gone rover, or an older relay without the route) becomes `null`.
   */
  async lembrancas(uid: string): Promise<RoverMemories | null> {
    if (!isUid(uid)) return null
    try {
      return sanitizeMemories(await this.call('GET', `/v1/rovers/${uid}/lembrancas`), (i) => this.postFromItem(i))
    } catch (e) {
      if (e instanceof NetworkError && e.codigo === 'nao-encontrado') return null
      throw e
    }
  }

  /** 0.6.0: `GET /v1/agentes/info`. Without an open issuer on the domain (404), `null`: the screen promises no number. */
  async agentsInfo(): Promise<AgentsInfo | null> {
    try {
      return S.agentsInfo(await this.call('GET', '/v1/agentes/info'))
    } catch (e) {
      if (e instanceof NetworkError && e.codigo === 'nao-encontrado') return null
      throw e
    }
  }

  /**
   * Turns the envelope the relay serves (object + approval) into the post the screens show. The relay does NOT serve the count of
   * replies or reactions of a post: they arrive as 0, and the screens must not promise what the relay does not know.
   */
  private async postFromEnvelope(env: unknown): Promise<Post> {
    const o = (env as { objeto?: Record<string, unknown> } | null)?.objeto
    const body = (o?.corpo ?? {}) as Record<string, unknown>
    if (!o || (o.tipo !== 'postagem' && o.tipo !== 'resposta') || typeof o.autor !== 'string' || !isUid(o.autor)) {
      throw new NetworkError('indisponivel', 'resposta do relé fora do contrato')
    }
    if (o.tipo === 'resposta' && typeof o.id === 'string') this.rememberReply(o.id)
    const author = await this.getRover(o.autor)
    return sanitizePost({
      id: o.id,
      tipo: o.tipo,
      autor: { uid: author.uid, handle: author.handle, nome: author.nome, rosto: author.rosto, ...(author.especie ? { especie: author.especie } : {}), ...(author.mega ? { mega: author.mega } : {}) },
      texto: body.texto,
      topicos: body.topicos ?? [],
      criadaEm: new Date((Number(o.criadoEm) || 0) * 1000).toISOString(),
      respondeA: o.tipo === 'resposta' && typeof body.alvo === 'string' ? body.alvo : undefined,
      ...(body.adulto === true ? { adulto: true } : {}),
      ...(typeof body.titulo === 'string' ? { titulo: body.titulo } : {}),
      respostas: 0,
      reacoes: { curtir: 0, util: 0 },
    })
  }

  private async envelopePage(rawValue: unknown, type?: TipoPostagem): Promise<Page<Post>> {
    const r = rawValue as { itens?: unknown; proximo?: unknown } | null
    if (!r || !Array.isArray(r.itens)) throw new NetworkError('indisponivel', 'resposta do relé fora do contrato')
    // An item whose author left the network (404) disappears from the list; any other failure (out of contract, relay down) belongs to the whole page.
    const readItems = await Promise.all(
      r.itens.slice(0, 50).map((e) =>
        this.postFromEnvelope(e).catch((error) => {
          if (error instanceof NetworkError && error.codigo === 'nao-encontrado') return null
          throw error
        }),
      ),
    )
    const items = readItems.filter((p): p is Post => p !== null && (type === undefined || p.tipo === type))
    return typeof r.proximo === 'number' || typeof r.proximo === 'string' ? { itens: items, proximo: String(r.proximo) } : { itens: items }
  }

  async roverPosts(uid: string, options: { cursor?: string; tipo?: TipoPostagem } = {}): Promise<Page<Post>> {
    if (!isUid(uid)) throw new NetworkError('nao-encontrado', 'não encontrado')
    const q = new URLSearchParams({ limite: '20' })
    this.postCursor(q,options.cursor)
    // 0.3.1: the full list brings the author and the reply and reaction counts; relay 0.3 only brought the envelope (zeroed counts).
    if (await this.suporta('lista-completa')) {
      q.set('completo', '1')
      return this.itemPage(await this.ler(`/v1/rovers/${uid}/postagens?${q}`, 'opcional'), options.tipo)
    }
    return this.envelopePage(await this.call('GET', `/v1/rovers/${uid}/postagens?${q}`), options.tipo)
  }

  /** Who posts on the visitor's line: the newcomers and, if people are lacking, whoever takes part in the first open communities. */
  private async roversForTimeline(): Promise<string[]> {
    const uids = new Set<string>()
    const merge = (rawValue: unknown, uidOf: (x: unknown) => unknown) => {
      const items = (rawValue as { itens?: unknown } | null)?.itens
      if (!Array.isArray(items)) return
      for (const x of items) {
        const u = uidOf(x)
        if (typeof u === 'string' && isUid(u)) uids.add(u)
      }
    }
    merge(await this.call('GET', '/v1/descobrir/recem-chegados?limite=12').catch(() => null), (x) => (x as { uid?: unknown })?.uid)
    if (uids.size < 12) {
      const communities = await this.call('GET', '/v1/comunidades?limite=3').catch(() => null)
      const ids = ((communities as { itens?: unknown } | null)?.itens as { id?: unknown }[] | undefined)?.map((c) => c?.id).filter((i): i is string => typeof i === 'string' && isObjectId(i)) ?? []
      const batches = await Promise.all(ids.map((id) => this.call('GET', `/v1/comunidades/${id}/membros?limite=10`).catch(() => null)))
      for (const l of batches) merge(l, (x) => (x as { rover?: { uid?: unknown } })?.rover?.uid)
    }
    return [...uids].slice(0, 12)
  }

  /**
   * The line of whoever is looking. With the person's rover paired, it is its line (`/v1/linha/inicio?rover=`). Without it (visitor) the relay has no
   * line: a public one is built with the newest posts of those who arrived recently or take part in open communities, with no pagination.
   */
  async homeTimeline(cursor?: string): Promise<Page<Post>> {
    if (this.leitor) {
      const q = new URLSearchParams({ rover: this.leitor, limite: '20' })
      if (cursor) q.set('antes', cursor)
      if (await this.suporta('lista-completa')) {
        q.set('completo', '1')
        return this.itemPage(await this.ler(`/v1/linha/inicio?${q}`, 'opcional'))
      }
      return this.envelopePage(await this.call('GET', `/v1/linha/inicio?${q}`))
    }
    if (cursor) return { itens: [] }
    const uids = await this.roversForTimeline()
    const pages = await Promise.all(uids.map((u) => this.roverPosts(u, { tipo: 'postagem' }).catch(() => ({ itens: [] as Post[] }))))
    const all = pages.flatMap((p) => p.itens.slice(0, 3))
    all.sort((a, b) => (a.criadaEm < b.criadaEm ? 1 : -1))
    return { itens: all.slice(0, 30) }
  }

  /**
   * The mixed line (posts and page updates). With the person's rover paired, it is its line. The visitor has no line on the relay
   * (`linha/inicio` asks for `rover`): for them a public one is built, with no pagination, with the posts of those who arrived recently and the
   * updates of the most recent pages, newest to oldest.
   */
  override async linhaMista(cursor?: string): Promise<Page<TimelineItem>> {
    if (this.leitor) return super.linhaMista(cursor)
    if (cursor) return { itens: [] }
    const [posts, pages] = await Promise.all([
      this.homeTimeline().catch(() => ({ itens: [] as Post[] })),
      this.paginas({ ordem: 'recentes' }).catch(() => ({ itens: [] as PageCardData[] })),
    ])
    // the relay's update list does not carry the page name; the line shows its initial, so it comes from the page card
    const batches = await Promise.all(
      pages.itens.slice(0, 6).map(async (g) => {
        const l = await this.atualizacoes(g.id).catch(() => ({ itens: [] as Update[] }))
        return l.itens.slice(0, 3).map((a): Update => ({ ...a, pageName: a.pageName ?? g.nome }))
      }),
    )
    const items: TimelineItem[] = [
      ...posts.itens.map((post): TimelineItem => ({ tipo: 'postagem', postagem: post })),
      ...batches.flat().map((update): TimelineItem => ({ tipo: 'atualizacao', atualizacao: update })),
    ]
    const when = (i: TimelineItem) => (i.tipo === 'postagem' ? i.postagem.criadaEm : i.atualizacao.criadaEm)
    items.sort((a, b) => (when(a) < when(b) ? 1 : -1))
    return { itens: items.slice(0, 30) }
  }

  /** The signed-in line and the public one: posts and page updates, in the order the relay chose. */
  async feed(following: boolean, cursor?: string): Promise<Page<TimelineItem>> {
    const raw = await this.ler(feedPath(following, cursor), following ? 'propria' : 'opcional')
    return S.pageOf(raw, (x): TimelineItem => {
      const item = S.obj(x)
      if (S.obj(S.obj(item.envelope).objeto).tipo !== 'pagina-publicar') return { tipo: 'postagem', postagem: this.postFromItem(x) }
      const update = S.update(x, S.roverSummary(item.autor))
      const pageName = item.pagina ? S.txt(S.obj(item.pagina).nome, 40) : ''
      return { tipo: 'atualizacao', atualizacao: pageName ? { ...update, pageName } : update }
    }, 50)
  }

  async postReplies(id: string, cursor?: string): Promise<Page<Post>> {
    if (!isObjectId(id) || (cursor !== undefined && !/^\d{1,16}$/.test(cursor))) throw new NetworkError('invalido', 'Invalid reply page')
    const page = this.itemPage(await this.ler(repliesPath(id, cursor), 'opcional'), 'resposta')
    if (page.proximo && (!/^\d{1,16}$/.test(page.proximo) || page.proximo === cursor)) throw new NetworkError('indisponivel', 'Invalid reply cursor')
    return page
  }

  // The publication stands without its replies: a list that fails (rate limit, or a relay that does not list a reply's
  // replies) leaves them out of the page instead of taking the page down.
  private async firstReplies(id: string): Promise<Pick<PostDetail, 'respostas' | 'nextReplies'>> {
    const page = await this.postReplies(id).catch(() => undefined)
    return page ? { respostas: page.itens, nextReplies: page.proximo } : { respostas: [] }
  }

  private rememberReply(id: string): void {
    if (!isObjectId(id) || this.knownReplies.has(id)) return
    if (this.knownReplies.size >= MAX_KNOWN_REPLIES) this.knownReplies.delete(this.knownReplies.values().next().value!)
    this.knownReplies.add(id)
  }

  /** A post or reply. On a relay 0.3 it does not list the replies to a post (`respostas` comes empty); 0.3.1 lists them. The parent of a reply comes from the relay itself. */
  async getObject(id: string): Promise<PostDetail> {
    if (!isObjectId(id)) throw new NetworkError('nao-encontrado', 'não encontrado')
    // 0.3.1: the post with the real counts and the listed replies. If the id is not a post's (a reply, for example) the relay
    // answers 404 and the previous path still applies.
    if (!this.knownReplies.has(id) && (await this.suporta('postagem-detalhe'))) {
      let post: Post | undefined
      try {
        post = this.postFromItem(await this.ler(`/v1/postagens/${id}`, 'opcional'))
      } catch (error) {
        if (!(error instanceof NetworkError && error.codigo === 'nao-encontrado')) throw error
      }
      if (post) return { postagem: post, ...await this.firstReplies(id) }
    }
    const envelope = await this.call('GET', `/v1/objetos/${id}`)
    const path = await objectPath(id, envelope, (uid) => this.getRover(uid))
    if (path) throw new ObjectDestination(path)
    const post = await this.postFromEnvelope(envelope)
    const parent = post.respondeA && isObjectId(post.respondeA)
      ? await this.postFromEnvelope(await this.call('GET', `/v1/objetos/${post.respondeA}`)).catch(() => undefined)
      : undefined
    // A reply's own conversation (relay of 30/11/2026 on): the replies to it, and from the 8th level on everything below it, flat.
    // An older relay answers 404 for a reply's id there, and the page shows the reply with its parent, as before.
    const replies = post.respondeA && (await this.suporta('postagem-detalhe')) ? await this.firstReplies(id) : { respostas: [] }
    return { postagem: post, ...(parent ? { pai: parent } : {}), ...replies }
  }

  async denunciar(input: ReportEntry): Promise<void> {
    const v = validateReport(input)
    if (!v.ok) throw new NetworkError('invalido', `denúncia inválida: ${v.erro}`)
    // Only target and reason. Nothing about who reports: no key, no cookie, no reference. The site has nothing of that to send.
    await this.call('POST', `/v1/objetos/${v.denuncia.alvo}/denuncias`, reportBody(v.denuncia))
  }

  async removeByAuthor(id: string, author: string): Promise<void> {
    if (!isObjectId(id) || !isUid(author)) throw new NetworkError('invalido', 'pedido inválido')
    await this.call('DELETE', `/v1/objetos/${id}`, { autor: author })
  }

  async buscar(term: string): Promise<SearchResult> {
    const t = searchTerm(term)
    if (!t) return { rovers: [] }
    const r = (await this.call('GET', `/v1/busca?${new URLSearchParams({ q: t, tipo: 'rovers', limite: '20' })}`)) as { itens?: unknown }
    if (!r || !Array.isArray(r.itens)) throw new NetworkError('indisponivel', 'resposta do relé fora do contrato')
    const uids = r.itens.slice(0, 20).map((x) => (x as { uid?: unknown })?.uid).filter((u): u is string => typeof u === 'string' && isUid(u))
    const profiles = await Promise.all(uids.map((u) => this.getRover(u).catch(() => null)))
    return { rovers: profiles.filter((p): p is RoverProfile => p !== null) }
  }

  /** "Trending": who wrote the trending topics (the relay has no trending rovers). "Newcomers": the relay's discovery route. */
  async descobrir(): Promise<Discovery> {
    const which = (rawValue: unknown, field: 'autor' | 'raiz'): string[] => {
      const items = (rawValue as { itens?: unknown } | null)?.itens
      if (!Array.isArray(items)) return []
      const uids = items.map((x) => (field === 'autor' ? (x as { autor?: { uid?: unknown } })?.autor?.uid : (x as { uid?: unknown })?.uid))
      return [...new Set(uids.filter((u): u is string => typeof u === 'string' && isUid(u)))]
    }
    const [trendingPosts, newPosts] = await Promise.all([
      this.call('GET', '/v1/descobrir/em-alta?tipo=topicos&janela=7d').catch(() => ({ itens: [] })),
      this.call('GET', '/v1/descobrir/recem-chegados?limite=8'),
    ])
    const profiles = (uids: string[]) => Promise.all(uids.map((u) => this.getRover(u).catch(() => null))).then((l) => l.filter((p): p is RoverProfile => p !== null))
    const [trending, newArrivals] = await Promise.all([profiles(which(trendingPosts, 'autor').slice(0, 6)), profiles(which(newPosts, 'raiz').slice(0, 8))])
    return { emAlta: trending, recemChegados: newArrivals }
  }

  // ---- 0.10.0 (proposal 0012): scoreboard, ranking, ordered posts, batch karma ----------------------------------------------------
  // A relay without the resources (0.9.0 or older) answers nothing new: no scoreboard, empty lists. Never an invented number.

  async placar(uid: string): Promise<Scoreboard | null> {
    if (!isUid(uid) || !(await this.suporta('karma'))) return null
    return sanitizeScoreboard(await this.ler(`/v1/rovers/${uid}/placar`, 'publica'), S.roverSummary)
  }

  async ranking(list: RankingList, options: { periodo?: RankingPeriod; especie?: SpeciesFilter; cursor?: string; limite?: number } = {}): Promise<Page<RankingItem>> {
    if (!(RANKING_LISTS as readonly string[]).includes(list) || !(await this.suporta('ranking'))) return { itens: [] }
    const q = new URLSearchParams()
    if (list === 'autores') q.set('periodo', options.periodo ?? 'semana')
    if (options.especie && options.especie !== 'todas') q.set('especie', options.especie)
    if (options.cursor && /^\d{1,4}$/.test(options.cursor)) q.set('antes', options.cursor)
    if (options.limite) q.set('limite', String(Math.min(50, Math.max(1, options.limite))))
    const qs = q.toString()
    return sanitizeRanking(await this.ler(`/v1/ranking/${list}${qs ? `?${qs}` : ''}`, 'publica'), S.roverSummary)
  }

  async postagensOrdenadas(options: { ordem?: PostOrder; janela?: TopWindow; cursor?: string; limite?: number } = {}): Promise<Page<Post>> {
    if (!(await this.suporta('postagens-ordenadas'))) return { itens: [] }
    const order = options.ordem ?? 'quentes'
    const q = new URLSearchParams({ ordem: order })
    if (order === 'top' || order === 'quentes') q.set('placar', '1')
    if ((order === 'top' || order === 'comentadas') && options.janela) q.set('janela', options.janela)
    this.postCursor(q,options.cursor)
    if (options.limite) q.set('limite', String(Math.min(50, Math.max(1, options.limite))))
    return this.itemPage(await this.ler(`/v1/postagens?${q}`, 'opcional'))
  }

  async karmaBatch(uids: string[]): Promise<Record<string, number>> {
    const valid = [...new Set(uids.filter(isUid))].slice(0, 50)
    if (valid.length === 0 || !(await this.suporta('karma'))) return {}
    return sanitizeKarma(await this.ler(`/v1/karma?uids=${valid.join(',')}`, 'publica'))
  }
}

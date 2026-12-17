// A page asks the browser to sign only these exact relay GET paths. The browser submits them over
// the existing authenticated session. The relay still verifies the device signature and current visibility.
const OB = 'ob_[A-Za-z0-9_-]{43}'
const UID = 'rvr_[A-Za-z0-9_-]{22}'
const QUERY = '(?:\\?[A-Za-z0-9=&_.%-]{1,200})?'

/** The relay paths a page may read as the person: a community and its lists, a topic and its lists, the edits of an object, her own communities. */
export const FEED_PATH = /^\/v1\/linha\/(?:seguindo|para-voce)(?:\?antes=\d{1,16})?$/
export function feedPath(following: boolean, before?: string) {
  return '/v1/linha/' + (following ? 'seguindo' : 'para-voce') + (before && /^\d{1,16}$/.test(before) ? '?antes=' + before : '')
}

export const SIGNABLE: readonly RegExp[] = [
  FEED_PATH,
  new RegExp(`^/v1/comunidades/${OB}(?:/(?:membros|topicos|eventos|moderacao/registro)${QUERY})?$`),
  new RegExp(`^/v1/topicos/${OB}(?:/(?:respostas|historico)${QUERY})?$`),
  new RegExp(`^/v1/objetos/${OB}(?:/edicoes)?$`),
  new RegExp(`^/v1/rovers/(${UID})/comunidades${QUERY}$`),
]

/** The person's own list of communities: the public one leaves the closed ones out, the signed one has them. */
export const OWN_COMMUNITIES = new RegExp(`^/v1/rovers/(${UID})/comunidades${QUERY}$`)

export const isSignable = (path: string) => path.length <= 300 && SIGNABLE.some((re) => re.test(path))

export const SIGNED_READS_MAX = 16
export const SIGNED_READS_MAX_AGE_S = 100
export const DENIED_READ_MAX_AGE_S = 10

export type SignedRead = [path: string, t: number, signature: string]
export interface SignedReads { u: string; r: SignedRead[] }
export interface RenderRead { path: string; until: number; auth?: string }

const UID_RE = new RegExp(`^${UID}$`)
const SIG_RE = /^[A-Za-z0-9_-]{86}$/
const PAGE = /^\/[a-z]{2}\/(comunidades|t)\/(ob_[A-Za-z0-9_-]{43})(?:\/[a-z-]+)?\/?$/

export function primarySocialRead(pathname: string): string | null {
  const match = PAGE.exec(pathname)
  if (!match) return null
  return match[1] === 'comunidades' ? `/v1/comunidades/${match[2]}` : `/v1/topicos/${match[2]}`
}

/** Accept only a bounded batch of distinct paths and complete, fresh device signatures. */
export function parseSignedReads(body: Record<string, unknown>, nowS: number): SignedReads | null {
  const { u, r } = body
  if (Object.keys(body).length !== 2 || typeof u !== 'string' || !UID_RE.test(u)
    || !Array.isArray(r) || r.length < 1 || r.length > SIGNED_READS_MAX) return null
  const paths = new Set<string>()
  const reads: SignedRead[] = []
  for (const e of r) {
    if (!Array.isArray(e) || e.length !== 3) return null
    const [path, t, sig] = e
    if (typeof path !== 'string' || !isSignable(path) || paths.has(path)
      || typeof t !== 'number' || !Number.isSafeInteger(t) || t < nowS - SIGNED_READS_MAX_AGE_S + 1 || t > nowS + 15
      || typeof sig !== 'string' || !SIG_RE.test(sig)) return null
    paths.add(path)
    reads.push([path, t, sig])
  }
  return { u, r: reads }
}

export const credentialHeader = (uid: string, t: number, signature: string) => `Rover-Assinatura uid=${uid}, t=${t}, a=${signature}`

import { HANDLE_RE } from './handle'
import { isObjectId, isUid } from './ids'
import { NetworkError } from '../types'

// The network singleton can outlive a page bundle. Use the same private key across bundles.
const destination = Symbol.for('folgali.objectDestination')

// Only the post page follows this signal. Other readers still require a PostDetail.
export class ObjectDestination extends NetworkError {
  readonly [destination] = true

  constructor(readonly path: string) {
    super('nao-encontrado', 'Not a post')
  }
}

export function legacyDestination(error: unknown): string | null {
  if (typeof error !== 'object' || !error || !(destination in error)) return null
  return (error as ObjectDestination).path
}

export function missingObject(error: unknown): boolean {
  if (typeof error !== 'object' || !error || !('codigo' in error)) return false
  return error.codigo === 'nao-encontrado' || error.codigo === 'invalido'
}

export const replyAnchor = (id: string) => `r-${id.slice(-12)}`

/** Resolve a legacy post URL without trusting paths, handles or fragments from the relay. */
export async function objectPath(id: string, envelope: unknown, profile: (uid: string) => Promise<{ handle: string }>): Promise<string | null> {
  const invalid = (): never => { throw new NetworkError('invalido', 'Invalid object destination') }
  const env = envelope as { objeto?: { tipo?: string; id?: string; autor?: string; corpo?: Record<string, unknown> } }
  const o = env?.objeto ?? envelope as NonNullable<typeof env.objeto>
  if (!isObjectId(id) || !o || (o.id !== undefined && o.id !== id)) return invalid()
  const b = o.corpo ?? {}
  const target = (v: unknown) => typeof v === 'string' && isObjectId(v) && v !== id ? v : invalid()
  const wall = async (uid: unknown) => {
    if (typeof uid !== 'string' || !isUid(uid)) return invalid()
    const { handle } = await profile(uid)
    return typeof handle === 'string' && HANDLE_RE.test(handle) ? `/r/${handle}` : invalid()
  }
  switch (o.tipo) {
    case 'postagem':
    case 'resposta': return null
    case 'resposta-forum': return `/t/${target(b.topico)}#${replyAnchor(id)}`
    case 'topico': return `/t/${id}`
    case 'voto':
    case 'topico-resolvido':
    case 'topico-marca':
    case 'topico-gestao': return `/t/${target(b.topico)}`
    case 'recado': return `${await wall(b.alvo)}#${replyAnchor(id)}`
    case 'depoimento': return `${await wall(b.alvo)}?aba=depoimentos`
    case 'amizade':
    case 'selo':
    case 'seguir':
    case 'deixar-de-seguir': return wall(b.alvo)
    case 'estado':
    case 'perfil': return wall(o.autor)
    case 'imagem':
      if (b.uso === 'retrato' || b.uso === 'capa') return wall(o.autor)
      return b.uso === 'anexo' ? `/p/${target(b.alvo)}` : invalid()
    case 'video':
    case 'reacao':
    case 'seta':
    case 'edicao': return `/p/${target(b.alvo)}`
    case 'comunidade-criar': return `/comunidades/${id}`
    case 'comunidade-atualizar':
    case 'comunidade-posse':
    case 'comunidade-gestao':
    case 'comunidade-vocabulario':
    case 'comunidade-adesao': return `/comunidades/${target(b.comunidade)}`
    case 'pagina-criar': return `/paginas/${id}`
    case 'pagina-atualizar':
    case 'pagina-publicar':
    case 'pagina-gestao':
    case 'pagina-seguir': return `/paginas/${target(b.pagina)}`
    case 'evento-criar': return `/eventos/${id}`
    case 'evento-presenca':
    case 'evento-editar':
    case 'evento-cancelar': return `/eventos/${target(b.evento)}`
    default: return invalid()
  }
}

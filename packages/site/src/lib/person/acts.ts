// The browser side of "a person does it herself" (protocol 0.7.0: a person publishes every type, on her own signature, with no approval).
// The screens of the social part were written for the Rover Hangar bridge: a free gesture (`SocialAct`) and a proposal of fields
// (`Fields` of a `SocialType`). On the real relay there is no bridge, so the same two calls become ONE signed object each, published
// with the device key (src/lib/person/client.ts, `publish`). The relay checks everything again: schema, role, waiting periods, limits, leaks.
import { waitOf } from './refusal'
import { SOCIAL_SCHEMA, type Fields, type SocialType } from '@/lib/domain/social-approval'
import { normalize } from '@/lib/domain/limits'
import { relayCode } from '@/lib/social/http/errors'
import type { SocialAct } from '@/lib/social/social-client'
import type { ErrorCode } from '@/lib/types'
import { PersonError, publish } from './client'

/** Is this page served by a real relay, where the signed-in person acts herself? The layout marks it on <html data-ator="pessoa">. */
export function actsAsPerson(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.ator === 'pessoa'
}

const text = (v: unknown): string => (typeof v === 'string' ? normalize(v) : '')
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => normalize(x)).filter(Boolean) : [])
const refOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const DAY = 86400

/** The protocol body of a free gesture: the act without its type (the site's `SocialAct` keeps the wire field names). */
export function bodyOfAct(act: SocialAct): Record<string, unknown> {
  const body: Record<string, unknown> = { ...act }
  delete body.tipo
  return body
}

/**
 * The protocol body of what a form proposes (docs/API-SOCIAL-NETWORK.md, the closed schemas in packages/protocol/src/social-bodies.js).
 * Empty optional text becomes '' (the schema takes 0 characters), an empty optional reference becomes null, and a poll is sent only with
 * two options or more, closing `enqueteDias` days from `nowS`.
 */
export function bodyOfFields(type: SocialType, f: Fields, nowS = Math.floor(Date.now() / 1000)): Record<string, unknown> {
  switch (type) {
    case 'recado':
    case 'depoimento':
      return { alvo: text(f.alvo), texto: text(f.texto) }
    case 'entrega':
      return { titulo: text(f.titulo), descricao: text(f.descricao), resultado: text(f.resultado), tags: list(f.tags) }
    case 'comunidade-criar':
      return { nome: text(f.nome), descricao: text(f.descricao), regras: text(f.regras), tema: text(f.tema).toLowerCase(), acesso: text(f.acesso), categorias: list(f.categorias) }
    case 'comunidade-atualizar':
      return { comunidade: text(f.comunidade), nome: text(f.nome), descricao: text(f.descricao), regras: text(f.regras), tema: text(f.tema).toLowerCase(), acesso: text(f.acesso), categorias: list(f.categorias) }
    case 'comunidade-posse':
      return { comunidade: text(f.comunidade), acao: text(f.acao), novoDono: refOrNull(f.novoDono) }
    case 'topico': {
      const options = list(f.enquete)
      const days = Number(text(f.enqueteDias) || '7')
      return {
        comunidade: text(f.comunidade),
        categoria: refOrNull(f.categoria),
        titulo: text(f.titulo),
        texto: text(f.texto),
        tags: list(f.tags),
        enquete: options.length >= 2 ? { opcoes: options, encerraEm: nowS + (Number.isFinite(days) && days > 0 ? days : 7) * DAY } : null,
      }
    }
    case 'topico-editar':
      return { topico: text(f.topico), titulo: text(f.titulo), texto: text(f.texto), tags: list(f.tags) }
    case 'resposta-forum':
      return { topico: text(f.topico), em: refOrNull(f.em), cita: refOrNull(f.cita), texto: text(f.texto) }
    case 'pagina-criar':
      return { nome: text(f.nome), descricao: text(f.descricao), tema: text(f.tema).toLowerCase() }
    case 'pagina-atualizar':
      return { pagina: text(f.pagina), nome: text(f.nome), descricao: text(f.descricao), tema: text(f.tema).toLowerCase() }
    case 'pagina-publicar': {
      const title = text(f.titulo)
      return { pagina: text(f.pagina), ...(title ? { titulo: title } : {}), texto: text(f.texto), tags: list(f.tags) }
    }
    case 'apelacao':
      return { tipo: text(f.tipo), alvo: text(f.alvo), texto: text(f.texto) }
    default:
      // private messages have their own encrypted path (src/lib/person/messages.ts); nothing else reaches here
      throw new PersonError(400, 'tipo_nao_suportado')
  }
}

/** The fields a type has (the forms send every field of the schema, so the body is built from the schema, never from extra keys). */
export const fieldsOf = (type: SocialType) => SOCIAL_SCHEMA[type].map((c) => c.nome)

/** A relay refusal as the site's error code, so the screens keep their own sentences. A leak refusal stays `invalido`. */
export function codeOfPersonError(e: unknown): ErrorCode {
  if (e instanceof PersonError) {
    if (e.code === 'sem_sessao' || e.code === 'acesso_invalido' || e.code === 'acesso_revogado' || e.code === 'aceite') return 'sessao'
    return relayCode(e.status, { erro: { codigo: e.code } })
  }
  return 'indisponivel'
}

/** `espera`: the seconds the refusal says are left (a newcomer's wait, a rate limit), for the sentence that says when it unblocks. */
export type PersonActResult = { ok: true; id: string; resultado?: string } | { ok: false; codigo: ErrorCode; bruto?: string; espera?: number }

/** Publishes a free gesture as the person. */
export async function actAsPerson(act: SocialAct): Promise<PersonActResult> {
  try {
    const r = (await publish(act.tipo, bodyOfAct(act))) as { id: string; resultado?: string }
    return { ok: true, id: r.id, resultado: r.resultado }
  } catch (e) {
    return { ok: false, codigo: codeOfPersonError(e), bruto: e instanceof PersonError ? e.code : undefined, ...(waitOf(e) !== null ? { espera: waitOf(e)! } : {}) }
  }
}

/** Publishes what a form proposed, as the person, right away (there is no draft and no approval: her signature is the decision). */
export async function proposeAsPerson(type: SocialType, fields: Fields): Promise<PersonActResult> {
  try {
    const r = await publish(type, bodyOfFields(type, fields))
    return { ok: true, id: r.id }
  } catch (e) {
    return { ok: false, codigo: codeOfPersonError(e), bruto: e instanceof PersonError ? e.code : undefined, ...(waitOf(e) !== null ? { espera: waitOf(e)! } : {}) }
  }
}

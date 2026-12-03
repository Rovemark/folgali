// Which cause a failed person act had (src/i18n/person-causes.ts holds the sentences): read from the refusal code the relay, the site or
// Rovemark answered, or from the kind of error the browser threw (no network, the device key refused by the browser).
import { PersonError } from './client'
import type { CauseKey } from '@/i18n/person-causes'

const ROVEMARK = new Set(['rovemark', 'resposta_invalida', 'acesso_expirado'])
const RELAY = new Set(['rele', 'nao_pronto', 'indisponivel', 'interno', 'erro_interno'])
const ATTESTATION = new Set(['atestado_vencido', 'atestado_invalido', 'atestado_antigo', 'assinatura_invalida', 'sem_atestado', 'emissor_desconhecido'])

/** The cause and the code to show next to it (the code is what support searches for; empty for the browser's own errors). */
export function causeOf(e: unknown): { key: CauseKey; code: string } {
  if (e instanceof PersonError) {
    const code = e.code
    if (code === 'rede' || e.status === 0) return { key: 'network', code }
    if (ROVEMARK.has(code)) return { key: 'rovemark', code }
    if (code === 'previo_incorreto') return { key: 'conflict', code }
    if (ATTESTATION.has(code)) return { key: 'attestation', code }
    if (code === 'bloqueado') return { key: 'blocked', code }
    if (RELAY.has(code) || e.status === 502 || e.status === 503 || e.status === 504) return { key: 'relay', code }
    return { key: 'unknown', code: code || String(e.status) }
  }
  // fetch rejects with a TypeError when the request never left (offline, DNS); WebCrypto and IndexedDB throw DOMException
  if (e instanceof TypeError) return { key: 'network', code: '' }
  if (typeof DOMException !== 'undefined' && e instanceof DOMException) return { key: 'device', code: e.name }
  return { key: 'unknown', code: e instanceof Error ? e.name : 'erro' }
}

/** The sentence for the person: the cause with what to do, and for an unmapped one the code, so it is never a bare "try again". */
export function causeText(texts: Record<CauseKey, string>, e: unknown): string {
  const { key, code } = causeOf(e)
  return texts[key].replace('{codigo}', code || '?')
}

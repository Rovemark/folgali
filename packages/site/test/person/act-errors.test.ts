// A refused social act on folgali (topic, reply, vote, join, invite, create) says its cause in plain words and when it unblocks, in the
// 12 languages; never the word "relay" nor an internal code. The case of 2026-12-02: a person who had just joined an open community
// tried to open a topic, the relay answered `em_carencia` and the screen said only "O relé não autorizou."
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { relayCode } from '@/lib/social/http/errors'
import { codeOfPersonError } from '@/lib/person/acts'
import { PersonError } from '@/lib/person/client'
import { actErrorText } from '@/lib/social/act-error'
import { LOCALES } from '@/lib/i18n-base'
import type { ErrorCode } from '@/lib/types'

const common = (lang: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/social/common.${lang}.json`, import.meta.url)), 'utf8')).socComum as { ato: { erro: Record<ErrorCode, string> }; erros: Record<string, { titulo: string; texto: string }> }
// the word for "relay" as each language wrote it on screen before
const RELAY_WORDS = /rel[eé]\b|relais|relay|リレー|릴레이|中继|ретранслятор|реле\b|المرحل|المُرحِّل/i

describe('a refused act says why', () => {
  it('the newcomer wait, the identity confirmation, a block, a closed account and an ended session have their own code', () => {
    expect(relayCode(403, { erro: { codigo: 'em_carencia' } })).toBe('em-carencia')
    for (const c of ['atestado_vencido', 'atestado_invalido', 'atestado_antigo', 'assinatura_invalida', 'sem_atestado', 'emissor_desconhecido']) expect(relayCode(403, { erro: { codigo: c } })).toBe('atestado')
    expect(relayCode(403, { erro: { codigo: 'bloqueado' } })).toBe('bloqueado')
    expect(relayCode(403, { erro: { codigo: 'atestado_revogado' } })).toBe('conta-encerrada')
    expect(codeOfPersonError(new PersonError(401, 'sem_sessao'))).toBe('sessao')
  })
  it('the wait is in the sentence, in the page language', () => {
    const pt = common('pt').ato.erro
    expect(actErrorText(pt, { codigo: 'em-carencia', espera: 52 * 60 }, 'pt')).toBe('Você entrou agora nesta comunidade. Poderá publicar aqui daqui a 52 minutos.')
    expect(actErrorText(common('en').ato.erro, { codigo: 'em-carencia', espera: 3600 }, 'en')).toBe('You just joined this community. You can post here in 1 hour.')
    expect(actErrorText(pt, { codigo: 'em-carencia' }, 'pt')).toContain('10 minutos')
  })
  it('in the 12 languages every act error exists, the new ones included, and none says "relay"', () => {
    const keys = Object.keys(common('pt').ato.erro)
    for (const k of ['em-carencia', 'atestado', 'bloqueado', 'sessao', 'conta-encerrada']) expect(keys).toContain(k)
    for (const lang of LOCALES) {
      const c = common(lang)
      expect(Object.keys(c.ato.erro).sort(), lang).toEqual([...keys].sort())
      for (const [k, v] of Object.entries(c.ato.erro)) {
        expect(v, `${lang}.${k}`).not.toMatch(RELAY_WORDS)
        expect(v, `${lang}.${k}`).not.toMatch(/[a-z]+_[a-z]+/)
      }
      expect(c.erros['fora-do-ar'].titulo, lang).not.toMatch(RELAY_WORDS)
      expect(c.ato.erro['em-carencia'], lang).toContain('{espera}')
    }
  })
})

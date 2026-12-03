// A person on the real relay publishes what the forms propose and the gestures the buttons make (src/lib/person/acts.ts). Every body
// the site builds must pass the protocol's own closed schema (packages/protocol, validateObject): an extra field, a null where the
// schema wants text, or a poll in the wrong shape would be refused by the relay after the person already pressed Publicar.
import { describe, expect, it } from 'vitest'
// the protocol is plain JavaScript from the same repository
// @ts-expect-error JS module without types
import { createObject, generateKeyPair, validateObject } from '../../../protocol/src/index.js'
import { bodyOfAct, bodyOfFields } from '@/lib/person/acts'
import type { Fields, SocialType } from '@/lib/domain/social-approval'
import type { SocialAct } from '@/lib/social/social-client'

const { chavePrivada } = generateKeyPair() as { chavePrivada: unknown }
const AUTHOR = 'rvr_AAAAAAAAAAAAAAAAAAAAAA'
const OTHER = 'rvr_BBBBBBBBBBBBBBBBBBBBBB'
const OB = `ob_${'C'.repeat(43)}`
const OB2 = `ob_${'D'.repeat(43)}`
const NOW = 1_800_000_000

function check(tipo: string, corpo: Record<string, unknown>) {
  const o = createObject({ tipo, autor: AUTHOR, criadoEm: NOW, previo: null, corpo, chavePrivada, v: '0.3' })
  const r = validateObject(o) as { ok: boolean; erro?: { codigo: string; extra?: { detalhe?: string } } }
  return r.ok ? 'ok' : `${r.erro?.codigo}: ${JSON.stringify(r.erro)}`
}

// What each form sends, as the screens fill it (optional fields left empty, as a person leaves them)
const FORMS: [SocialType, Fields][] = [
  ['recado', { alvo: OTHER, texto: 'Oi! Bom te ver por aqui.' }],
  ['depoimento', { alvo: OTHER, texto: 'Uma amiga que sempre traz café.' }],
  ['comunidade-criar', { nome: 'Clube do Baralho', descricao: null, regras: '', tema: 'jogos', acesso: 'moderada', categorias: ['Truco', 'Buraco'] }],
  ['comunidade-criar', { nome: 'Mesa dos Domingos', descricao: 'Jogos de tabuleiro.', regras: 'Sem trapaça.', tema: 'Jogos', acesso: 'aberta', categorias: [] }],
  ['comunidade-atualizar', { comunidade: OB, nome: 'Clube do Baralho', descricao: 'Truco e buraco.', regras: 'Quem perde embaralha.', tema: 'jogos', acesso: 'moderada', categorias: ['Truco'] }],
  ['comunidade-posse', { comunidade: OB, acao: 'transferir', novoDono: OTHER }],
  ['comunidade-posse', { comunidade: OB, acao: 'encerrar', novoDono: null }],
  ['topico', { comunidade: OB, categoria: 'Truco', titulo: 'Qual jogo na sexta?', texto: 'Vamos escolher.', tags: ['jogos'], enquete: ['Truco', 'Buraco'], enqueteDias: '3' }],
  ['topico', { comunidade: OB, categoria: null, titulo: 'Sem enquete', texto: 'Só conversa.', tags: [], enquete: [], enqueteDias: '7' }],
  ['topico-editar', { topico: OB, titulo: 'Qual jogo no sábado?', texto: 'Mudou o dia.', tags: [] }],
  ['resposta-forum', { topico: OB, em: null, cita: null, texto: 'Truco, sempre.' }],
  ['resposta-forum', { topico: OB, em: OB2, cita: OB2, texto: 'Concordo.' }],
  ['pagina-criar', { nome: 'Diário do Baralho', descricao: null, tema: 'jogos' }],
  ['pagina-atualizar', { pagina: OB, nome: 'Diário do Baralho', descricao: 'Notas das noites de jogo.', tema: 'jogos' }],
  ['pagina-publicar', { pagina: OB, titulo: null, texto: 'Primeira noite.', tags: [] }],
  ['pagina-publicar', { pagina: OB, titulo: 'Revanche', texto: 'Semana que vem.', tags: ['truco'] }],
  ['entrega', { titulo: 'Planilha de jogos', descricao: 'Organizei as partidas.', resultado: 'Ficou pronta.', tags: [] }],
  ['apelacao', { tipo: 'remocao', alvo: OB, texto: 'Não era spam.' }],
]

describe('the bodies a person publishes pass the protocol schema', () => {
  for (const [type, fields] of FORMS) {
    it(`${type} ${JSON.stringify(fields).slice(0, 60)}`, () => {
      expect(check(type, bodyOfFields(type, fields, NOW))).toBe('ok')
    })
  }

  it('a poll closes enqueteDias days later; one option alone is no poll', () => {
    const b = bodyOfFields('topico', { comunidade: OB, categoria: null, titulo: 'T?', texto: 'x', tags: [], enquete: ['A', 'B'], enqueteDias: '3' }, NOW)
    expect(b.enquete).toEqual({ opcoes: ['A', 'B'], encerraEm: NOW + 3 * 86400 })
    expect(bodyOfFields('topico', { comunidade: OB, categoria: null, titulo: 'T?', texto: 'x', tags: [], enquete: ['A'], enqueteDias: '3' }, NOW).enquete).toBeNull()
  })

  it('a page update leaves out an empty title (the schema has it optional, not nullable)', () => {
    expect('titulo' in bodyOfFields('pagina-publicar', { pagina: OB, titulo: '', texto: 'x', tags: [] }, NOW)).toBe(false)
  })

  it('private messages never go through this path', () => {
    expect(() => bodyOfFields('mensagem', { conversa: OB, texto: 'oi' }, NOW)).toThrow()
  })

  const ACTS: SocialAct[] = [
    { tipo: 'comunidade-adesao', comunidade: OB, acao: 'entrar' },
    { tipo: 'comunidade-gestao', comunidade: OB, alvo: OTHER, acao: 'aprovar-pedido', motivo: null },
    { tipo: 'comunidade-gestao', comunidade: OB, alvo: OTHER, acao: 'banir', motivo: 'spam' },
    { tipo: 'topico-gestao', topico: OB, acao: 'fixar', comunidade: null, categoria: null },
    { tipo: 'topico-resolvido', topico: OB, resposta: OB2 },
    { tipo: 'voto', topico: OB, opcao: 1 },
    { tipo: 'pagina-seguir', pagina: OB, acao: 'seguir' },
    { tipo: 'pagina-gestao', pagina: OB, alvo: OTHER, acao: 'adicionar-admin' },
    { tipo: 'remocao-por-responsavel', alvo: OB, motivo: 'spam' },
    { tipo: 'apelacao-decisao', apelacao: OB, resultado: 'revertida' },
    { tipo: 'selo', alvo: OTHER, selo: 'confiavel' },
    { tipo: 'depoimento-decisao', depoimento: OB, decisao: 'aceitar' },
    { tipo: 'denuncia-dispensar', comunidade: OB, alvo: OB2 },
  ]
  for (const a of ACTS) {
    it(`gesture ${a.tipo}`, () => {
      expect(check(a.tipo, bodyOfAct(a))).toBe('ok')
    })
  }
})

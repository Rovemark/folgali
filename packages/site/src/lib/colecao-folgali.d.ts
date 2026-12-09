export interface PreferenciaColecao {
  visivel: boolean
  destaques: string[]
}
export interface PreferenciaColecaoDoDono extends PreferenciaColecao {
  disponiveis: string[]
}
export interface VisualColecao {
  imagem: string
  animacao?: string
}
export interface PecaColecao {
  id: string
  nome: string
  tipo: 'detalhe' | 'fundo' | 'acessorio' | 'veste' | 'pose' | 'animacao' | 'efeito' | 'cor' | 'conjunto' | 'selo'
  raridade: 'comum' | 'incomum' | 'especial' | 'raro' | 'epico' | 'lendario' | 'mitico' | 'limitado' | 'exclusivo'
  visual: VisualColecao
  equipada: boolean
  numeroSerie?: number
}
export interface ColecaoPublica {
  pecas: PecaColecao[]
}
export const ROTA_COLECAO_FOLGALI: RegExp
export const ROTA_COLECAO_RELE: '/interno/folgali/colecao'
export const LIMITE_COLECAO_FOLGALI: number
export function lerPreferenciaColecao(v: unknown): PreferenciaColecao | null
export function lerPreferenciaColecaoDoDono(v: unknown): PreferenciaColecaoDoDono | null
export function lerVisualColecao(v: unknown): VisualColecao | null
export function lerColecaoPublica(v: unknown): ColecaoPublica | null

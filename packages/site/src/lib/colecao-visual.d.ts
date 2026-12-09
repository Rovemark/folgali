import type { ColecaoPublica, PreferenciaColecao, PreferenciaColecaoDoDono } from './colecao-folgali.js'
export type PosicaoVisual = 'maos' | 'tronco' | 'costas' | 'fundo'
export type CamadaColecao = { id: string; posicao: PosicaoVisual }
export interface ColecaoPublicaVisual extends ColecaoPublica {
  visual: CamadaColecao[]
}
export interface PreferenciaColecaoVisual extends PreferenciaColecao {
  visual: boolean
}
export interface PreferenciaColecaoVisualDoDono extends PreferenciaColecaoDoDono {
  visual: boolean
}
export function versaoVisualColecao(url: unknown): boolean
export function posicaoVisualColecao(posicao: unknown, tipo: unknown): posicao is PosicaoVisual
export function lerPreferenciaColecaoVisual(v: unknown): PreferenciaColecaoVisual | null
export function lerPreferenciaColecaoVisualDoDono(v: unknown): PreferenciaColecaoVisualDoDono | null
export function lerColecaoPublicaVisual(v: unknown): ColecaoPublicaVisual | null

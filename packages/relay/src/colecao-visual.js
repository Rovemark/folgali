import { lerColecaoPublica, lerPreferenciaColecao, lerPreferenciaColecaoDoDono } from './colecao-folgali.js'

const tiposPorPosicao = Object.freeze({
  maos: 'acessorio', tronco: 'veste', costas: 'acessorio', fundo: 'fundo',
})

export function versaoVisualColecao(url) {
  return typeof url === 'string' && url.split('?')[1] === 'v=2'
}

export function posicaoVisualColecao(posicao, tipo) {
  return typeof posicao === 'string' && Object.hasOwn(tiposPorPosicao, posicao) && tiposPorPosicao[posicao] === tipo
}

function comVisual(valor, ler) {
  if (!valor || typeof valor !== 'object' || typeof valor.visual !== 'boolean') return null
  const { visual, ...resto } = valor
  const valido = ler(resto)
  return valido && (!visual || valido.visivel) ? { ...valido, visual } : null
}

export const lerPreferenciaColecaoVisual = valor => comVisual(valor, lerPreferenciaColecao)
export const lerPreferenciaColecaoVisualDoDono = valor => comVisual(valor, lerPreferenciaColecaoDoDono)

export function lerColecaoPublicaVisual(valor) {
  if (!valor || typeof valor !== 'object') return null
  const versaoAntiga = lerColecaoPublica(valor)
  if (versaoAntiga) return { ...versaoAntiga, visual: [] }
  const { visual, ...resto } = valor
  const colecao = lerColecaoPublica(resto)
  if (!colecao || !Array.isArray(visual) || visual.length > Object.keys(tiposPorPosicao).length) return null
  const ids = new Set(), posicoes = new Set()
  for (const camada of visual) {
    if (!camada || typeof camada !== 'object' || Object.keys(camada).length !== 2) return null
    const { id, posicao } = camada
    const peca = colecao.pecas.find(p => p.id === id)
    if (!peca || !posicaoVisualColecao(posicao, peca.tipo) || ids.has(id) || posicoes.has(posicao)) return null
    ids.add(id); posicoes.add(posicao)
  }
  return { ...colecao, visual: visual.map(({id,posicao}) => ({id,posicao})) }
}

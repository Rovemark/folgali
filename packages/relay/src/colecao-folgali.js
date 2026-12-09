// Projeção pública da Loja na Folgali. Não altera o contrato de equipamento.
export const ROTA_COLECAO_FOLGALI = /^\/v1\/rovers\/([A-Za-z0-9_-]{1,64})\/colecao-folgali$/
export const ROTA_COLECAO_RELE = '/interno/folgali/colecao'
export const LIMITE_COLECAO_FOLGALI = 24
const id = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const raridades = new Set(['comum', 'incomum', 'especial', 'raro', 'epico', 'lendario', 'mitico', 'limitado', 'exclusivo'])
const tipos = new Set(['detalhe', 'fundo', 'acessorio', 'veste', 'pose', 'animacao', 'efeito', 'cor', 'conjunto', 'selo'])
const valido = (v) => typeof v === 'string' && v.length <= 64 && id.test(v)
const fechado = (v, campos) => v !== null && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === campos.length && campos.every((k) => Object.hasOwn(v, k))
const listaIds = (v, max) => Array.isArray(v) && v.length <= max && v.every(valido) && new Set(v).size === v.length

export function lerPreferenciaColecao(v) {
  if (!fechado(v, ['visivel', 'destaques']) || typeof v.visivel !== 'boolean' || !listaIds(v.destaques, LIMITE_COLECAO_FOLGALI)) return null
  return { visivel: v.visivel, destaques: [...v.destaques] }
}

export function lerPreferenciaColecaoDoDono(v) {
  if (!fechado(v, ['visivel', 'destaques', 'disponiveis']) || !listaIds(v.disponiveis, LIMITE_COLECAO_FOLGALI * 4)) return null
  const preferencia = lerPreferenciaColecao({ visivel: v.visivel, destaques: v.destaques })
  return preferencia ? { ...preferencia, disponiveis: [...v.disponiveis] } : null
}

/** Apenas mídia do próprio site. O quadro inicial é sempre estático, mesmo para peças animadas. */
export function lerVisualColecao(v) {
  if (!fechado(v, ['imagem']) && !fechado(v, ['imagem', 'animacao'])) return null
  const { imagem, animacao } = v
  if (typeof imagem !== 'string' || imagem.length > 180 || !/^\/colecao\/[a-z0-9-]+\.(webp|png|avif)$/.test(imagem)) return null
  if (Object.hasOwn(v, 'animacao') && (typeof animacao !== 'string' || animacao.length > 180 ||
      !/^\/colecao\/[a-z0-9-]+\.webm$/.test(animacao))) return null
  return { imagem, ...(animacao ? { animacao } : {}) }
}

function lerPeca(v) {
  const campos = ['id', 'nome', 'tipo', 'raridade', 'visual', 'equipada']
  if (!fechado(v, campos) && !fechado(v, [...campos, 'numeroSerie'])) return null
  const { id: item, nome, tipo, raridade, equipada, numeroSerie } = v
  const visual = lerVisualColecao(v.visual)
  if (!valido(item) || typeof nome !== 'string' || !nome.trim() || nome.length > 100 ||
      /[\u0000-\u001f\u007f]/u.test(nome) || !tipos.has(tipo) || !raridades.has(raridade) ||
      !visual || typeof equipada !== 'boolean') return null
  if (Object.hasOwn(v, 'numeroSerie') && (!Number.isSafeInteger(numeroSerie) || numeroSerie < 1)) return null
  return { id: item, nome, tipo, raridade, visual, equipada, ...(numeroSerie ? { numeroSerie } : {}) }
}

export function lerColecaoPublica(v) {
  if (!fechado(v, ['pecas']) || !Array.isArray(v.pecas) || v.pecas.length > LIMITE_COLECAO_FOLGALI) return null
  const pecas = v.pecas.map(lerPeca)
  if (pecas.some((p) => !p) || new Set(pecas.map((p) => p.id)).size !== pecas.length ||
      pecas.filter((p) => p.equipada).length > 1) return null
  return { pecas }
}

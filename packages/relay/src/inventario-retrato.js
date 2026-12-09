import { ROTA_COLECAO_RELE, lerColecaoPublica } from './colecao-folgali.js'
import { lerColecaoPublicaVisual } from './colecao-visual.js'
import { PORTRAIT_PARTS } from '../../protocol/src/limits.js'

/** A peça conferida é uma projeção da leitura. O objeto assinado e o retrato de base continuam intactos. */
export async function comEquipamentoDeLoja(perfil, consultar) {
  const retrato = perfil.retrato
  if (!consultar || perfil.especie !== 'rover' || !retrato?.corpo || perfil.retratoImagem) return perfil
  const peca = await consultar({ uid: perfil.uid, emissor: perfil.emissor, chave: perfil.chave, handle: perfil.handle })
  const campo = PORTRAIT_PARTS.veste.includes(peca) ? 'veste' : PORTRAIT_PARTS.acessorio.includes(peca) ? 'acessorio' : null
  return campo ? { ...perfil, retrato: { ...retrato, [campo]: peca } } : perfil
}

function consultarInventario(origem, token, caminho, ler, fetchImpl) {
  if (!origem && !token) return null
  const url = new URL(caminho, origem)
  const local = url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)
  if ((!local && url.protocol !== 'https:') || url.username || url.password || !/^[0-9a-f]{64}$/.test(token ?? '')) {
    throw new Error('Configure uma origem HTTPS e uma chave dedicada de 32 bytes para a projeção pública da Loja.')
  }
  return async (vinculo) => {
    try {
      const r = await fetchImpl(url, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(1200),
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(vinculo),
      })
      if (!r.ok) return null
      const j = await r.json()
      return j?.ok === true ? ler(j.dados) : null
    } catch { return null }
  }
}

export function consultarColecaoDeLoja(origem, token, fetchImpl = fetch) {
  const v1 = consultarInventario(origem, token, ROTA_COLECAO_RELE, lerColecaoPublica, fetchImpl)
  if (!v1) return null
  const v2 = consultarInventario(origem, token, ROTA_COLECAO_RELE + '?v=2', lerColecaoPublicaVisual, fetchImpl)
  return (vinculo, pedirVisual) => (pedirVisual ? v2 : v1)(vinculo)
}

export function consultarEquipamentoDeLoja(origem, token, fetchImpl = fetch) {
  return consultarInventario(origem, token, '/interno/folgali/equipamento',
    (dados) => Object.keys(dados ?? {}).length === 1 && typeof dados.peca === 'string' ? dados.peca : null, fetchImpl)
}

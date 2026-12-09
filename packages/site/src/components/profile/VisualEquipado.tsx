'use client'

import { useEffect, useMemo, useState } from 'react'
import Rover from '@/components/Rover'
import type { CamadaColecao, ColecaoPublicaVisual } from '@/lib/colecao-visual'
import type { PecaColecao } from '@/lib/colecao-folgali'
import type { Spec } from '@/lib/rover/engine'
import type { ArteVestida } from '@/lib/rover/colecao'

const mensagem = {
  pt: { abrir: 'Ver visual equipado', fechar: 'Fechar visual equipado', lista: 'Peças no visual', animar: 'Animar fundo', pausar: 'Pausar fundo' },
  en: { abrir: 'See equipped look', fechar: 'Close equipped look', lista: 'Items in this look', animar: 'Animate background', pausar: 'Pause background' },
}

export function useMovimentoDoFundo(animacao?: string) {
  const [permitido, permitir] = useState(false)
  const [ativo, animar] = useState(false)
  useEffect(() => {
    if (!animacao || typeof window.matchMedia !== 'function' || !document.createElement('video').canPlayType('video/webm')) return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const atualizar = () => {
      permitir(!media.matches)
      if (media.matches) animar(false)
    }
    atualizar()
    media.addEventListener('change', atualizar)
    return () => media.removeEventListener('change', atualizar)
  }, [animacao])
  return { permitido: Boolean(animacao && permitido), ativo: Boolean(animacao && permitido && ativo), animar,
    falhar: () => { animar(false); permitir(false) } }
}

type Props = {
  visual: ColecaoPublicaVisual['visual']
  pecas: PecaColecao[]
  ficha: Spec
  lang: string
  alvo: (id: string) => string
}

export default function VisualEquipado({ visual, pecas, ficha, lang, alvo }: Props) {
  const t = mensagem[lang === 'pt' ? 'pt' : 'en']
  const [aberto, abrir] = useState(false)
  const itens = useMemo(() => {
    const catalogo = new Map(pecas.map(p => [p.id, p]))
    return visual.flatMap(c => {
      const peca = catalogo.get(c.id)
      return peca ? [{ peca, posicao: c.posicao }] : []
    })
  }, [pecas, visual])
  if (!itens.length) return null

  return <div className="pf-visual-equipado">
    <button className="btn" type="button" aria-expanded={aberto} onClick={() => abrir(!aberto)}>{aberto ? t.fechar : t.abrir}</button>
    {aberto && <Palco key={itens.map(i => i.peca.id).join(',')} itens={itens} ficha={ficha} t={t} alvo={alvo} />}
  </div>
}

function Palco({ itens, ficha, t, alvo }: {
  itens: { peca: PecaColecao; posicao: CamadaColecao['posicao'] }[]
  ficha: Spec
  t: typeof mensagem.pt
  alvo: Props['alvo']
}) {
  const fundo = itens.find(x => x.posicao === 'fundo')?.peca
  const animacao = fundo?.visual.animacao
  const { permitido, ativo, animar, falhar } = useMovimentoDoFundo(animacao)
  const camadas = useMemo(() => itens.flatMap<ArteVestida>(({ peca, posicao }) => posicao === 'fundo' ? [] :
    [{ id: peca.id, posicao, imagem: peca.visual.imagem }]), [itens])
  const { corpo, cor, olhos, boca, acessorios } = ficha
  return <>
    <div className="pf-palco-equipado" data-visual-equipado>
      {fundo && (
        /* eslint-disable-next-line @next/next/no-img-element -- imagem estática de catálogo */
        <img className="pf-palco-fundo" src={fundo.visual.imagem} alt="" data-fundo-colecao={fundo.id} />
      )}
      {ativo && animacao && <video className="pf-palco-fundo" src={animacao} poster={fundo?.visual.imagem}
        autoPlay muted loop playsInline preload="none" aria-hidden="true" onError={falhar} />}
      <Rover ficha={{ corpo, cor, olhos, boca, acessorios }} rotulo={t.lista} t={0} altura={190} maxWidth={210} camadas={camadas} />
    </div>
    {permitido && <button className="pf-colecao-movimento" type="button" onClick={() => animar(!ativo)}>{ativo ? t.pausar : t.animar}</button>}
    <ul className="pf-visual-pecas" aria-label={t.lista}>
      {itens.map(({ peca }) => <li key={peca.id}><a href={'#' + alvo(peca.id)}>{peca.nome}</a></li>)}
    </ul>
  </>
}

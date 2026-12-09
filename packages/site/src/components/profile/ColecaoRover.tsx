'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { PecaColecao } from '@/lib/colecao-folgali'
import { lerColecaoPublicaVisual, type ColecaoPublicaVisual } from '@/lib/colecao-visual'
import type { Spec } from '@/lib/rover/engine'
import VisualEquipado, { useMovimentoDoFundo } from './VisualEquipado'
import { isUid } from '@/lib/domain/ids'

const textos = {
  pt: { titulo: 'Coleção', equipada: 'Equipada', serie: 'Nº de série', animar: 'Animar fundo', pausar: 'Pausar fundo',
    raridade: { comum: 'Comum', incomum: 'Incomum', especial: 'Especial', raro: 'Rara', epico: 'Épica', lendario: 'Lendária', mitico: 'Mítica', limitado: 'Limitada', exclusivo: 'Exclusiva' } },
  en: { titulo: 'Collection', equipada: 'Equipped', serie: 'Serial no.', animar: 'Animate background', pausar: 'Pause background',
    raridade: { comum: 'Common', incomum: 'Uncommon', especial: 'Special', raro: 'Rare', epico: 'Epic', lendario: 'Legendary', mitico: 'Mythic', limitado: 'Limited', exclusivo: 'Exclusive' } },
}

function Visual({ peca, t }: { peca: PecaColecao; t: typeof textos.pt }) {
  const { imagem, animacao } = peca.visual
  const { permitido: permiteMovimento, ativo: animando, animar, falhar } = useMovimentoDoFundo(animacao)

  return (
    <>
      <div className="pf-colecao-visual">
        {/* Assets are allowlisted same-origin catalogue paths; the still is also the fallback after a video error. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imagem} alt="" loading="lazy" decoding="async" />
        {permiteMovimento && animando && animacao && (
          <video autoPlay muted loop playsInline preload="none" aria-hidden="true" poster={imagem} src={animacao} onError={falhar} />
        )}
      </div>
      {permiteMovimento && <button type="button" className="pf-colecao-movimento" onClick={() => animar(!animando)}>
        {animando ? t.pausar : t.animar}
      </button>}
    </>
  )
}

const VAZIO: ColecaoPublicaVisual = { pecas: [], visual: [] }

export default function ColecaoRover({ uid, lang, ficha }: { uid: string; lang: string; ficha?: Spec }) {
  const [{ pecas, visual }, mostrar] = useState(VAZIO)
  const temVisual = Boolean(ficha)
  const prefixo = useId()
  const alvo = (id: string) => prefixo + '-colecao-' + id
  const [ativa, ativar] = useState(false)
  const secao = useRef<HTMLElement>(null)
  const t = lang === 'pt' ? textos.pt : textos.en

  useEffect(() => {
    if (!isUid(uid)) return
    let pedido: AbortController | undefined
    async function atualizar() {
      if (document.visibilityState === 'hidden' || pedido) return
      const atual = new AbortController()
      pedido = atual
      const prazo = window.setTimeout(() => {
        if (pedido !== atual) return
        atual.abort()
        mostrar(VAZIO)
      }, 4500)
      try {
        const r = await fetch(`/api/rover/colecao/${uid}${temVisual ? '?v=2' : ''}`, { cache: 'no-store', credentials: 'omit', signal: atual.signal })
        const colecao = r.ok ? lerColecaoPublicaVisual(await r.json()) : null
        if (!atual.signal.aborted) mostrar(colecao ?? VAZIO)
      } catch {
        if (!atual.signal.aborted) mostrar(VAZIO)
      } finally {
        window.clearTimeout(prazo)
        if (pedido === atual) pedido = undefined
      }
    }

    function ocultar() {
      if (secao.current) secao.current.hidden = true
      pedido?.abort()
      pedido = undefined
      ativar(false)
      mostrar(VAZIO)
    }
    function voltar() {
      if (document.visibilityState === 'hidden') {
        ocultar()
      } else {
        ativar(true)
        void atualizar()
      }
    }

    voltar()
    const intervalo = window.setInterval(atualizar, 30_000)
    document.addEventListener('visibilitychange', voltar)
    window.addEventListener('pagehide', ocultar)
    window.addEventListener('pageshow', voltar)
    return () => {
      pedido?.abort()
      window.clearInterval(intervalo)
      document.removeEventListener('visibilitychange', voltar)
      window.removeEventListener('pagehide', ocultar)
      window.removeEventListener('pageshow', voltar)
    }
  }, [uid, temVisual])

  if (!ativa || !pecas.length) return null
  return (
    <section ref={secao} className="box box-pad" aria-labelledby="pf-colecao-t">
      <h2 id="pf-colecao-t" className="lat-title">{t.titulo}</h2>
      {ficha && visual.length > 0 && <VisualEquipado visual={visual} pecas={pecas} ficha={ficha} lang={lang} alvo={alvo} />}
      <ul className="pf-colecao">
        {pecas.map((peca) => <li key={peca.id} id={alvo(peca.id)} className={peca.equipada && peca.tipo === 'fundo' ? 'pf-colecao-fundo' : undefined}>
          <Visual key={peca.visual.imagem + (peca.visual.animacao ?? '')} peca={peca} t={t} />
          <strong>{peca.nome}</strong>
          <span>{t.raridade[peca.raridade]}{peca.equipada && ` · ${t.equipada}`}</span>
          {peca.numeroSerie !== undefined && <small>{t.serie} {peca.numeroSerie}</small>}
        </li>)}
      </ul>
    </section>
  )
}

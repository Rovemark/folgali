import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BENEFITS, PLANS, canAccessDrop, canUsePose, previewPlan, remainingGallerySlots, remainingSeasonPieces } from '@/lib/folgali/plan-benefits'
import { readPlanEntitlement } from '@/lib/folgali/plan-benefits-server'
import { galleryEnabled } from '@/lib/folgali/rover-gallery'
import { roverBadgeEnabled } from '@/lib/folgali/rover-badge'
import { currentAccess } from '@/lib/folgali/session'
import { consentOf } from '@/lib/folgali/vault'
import './preview.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

const text = {
  pt: {
    title: 'Benefícios na folgali', intro: 'Bancada privada dos planos do Rover Hangar.',
    free: 'Grátis', plan: 'Plano em destaque', feature: 'Benefício', badge: 'Selo no perfil', collection: 'Itens da coleção',
    photos: 'Fotos na galeria', unlimited: 'Sem teto previsto', poses: 'Poses', all: 'Todas', early: 'Acesso antecipado',
    hours: '24 horas antes', rovs: 'Rovs mensais', pending: 'A confirmar',
    current: 'Plano da sua conta', unavailable: 'Plano indisponível. Recarregue para consultar a Rovemark.',
    gallery: 'Gerenciar galeria',
    badgePreview: 'Prévia do selo', examples: 'Simulação de uso', slots: 'Vagas depois de 6 fotos',
    pieces: 'Peças restantes depois de 2 nesta temporada', pose: '11ª pose', drop: 'Drop com 12 horas de antecedência',
    allowed: 'Disponível', denied: 'Fora do plano', accessories: 'Os acessórios gratuitos continuam disponíveis em todos os planos.',
    equal: 'Os planos têm o mesmo alcance e a mesma ordenação nas publicações.',
    access: 'A folgali é gratuita para contas Rovemark. Esta bancada só consulta o plano e simula os benefícios.',
  },
  en: {
    title: 'Benefits on folgali', intro: 'Private test environment for Rover Hangar plans.',
    free: 'Free', plan: 'Highlighted plan', feature: 'Benefit', badge: 'Profile badge', collection: 'Collection items',
    photos: 'Gallery photos', unlimited: 'No limit planned', poses: 'Poses', all: 'All', early: 'Early access',
    hours: '24 hours early', rovs: 'Monthly Rovs', pending: 'To be confirmed',
    current: 'Your account plan', unavailable: 'Plan unavailable. Reload to check with Rovemark.',
    gallery: 'Manage gallery',
    badgePreview: 'Badge preview', examples: 'Usage examples', slots: 'Slots after 6 photos',
    pieces: 'Pieces left after 2 this season', pose: '11th pose', drop: 'Drop 12 hours before release',
    allowed: 'Available', denied: 'Outside your plan', accessories: 'Free accessories remain available with every plan.',
    equal: 'Posts have the same reach and ordering on every plan.',
    access: 'Folgali is free for Rovemark accounts. The test environment reads the plan and simulates benefits.',
  },
}

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ plano?: string | string[] }> }

export default async function BenefitsPreview({ params, searchParams }: Props) {
  const { lang } = await params
  if ((lang !== 'pt' && lang !== 'en') || process.env.FOLGALI_PRIVATE_PLAN_PREVIEW !== 'sim') notFound()
  const access = await currentAccess()
  if (!access || !consentOf(access.pessoa)) notFound()
  const entitlement = await readPlanEntitlement(access)
  if (entitlement.status === 'revoked') notFound()

  const t = text[lang]
  const active = entitlement.status === 'confirmed' ? entitlement.plan : null
  const { plano } = await searchParams
  const selected = plano === undefined ? active ?? 'gratis' : previewPlan(plano)
  const labels = { gratis: t.free, plus: 'Plus', pro: 'Pro', max: 'Max' }
  const rows = [
    [t.badge, PLANS.map((id) => BENEFITS[id].badge ?? '—')],
    [t.collection, PLANS.map((id) => BENEFITS[id].collection || '—')],
    [t.photos, PLANS.map((id) => BENEFITS[id].photos ?? t.unlimited)],
    [t.poses, PLANS.map((id) => {
      const { included, additional } = BENEFITS[id].poses
      if (additional === 'all') return t.all
      return additional ? `${included} + ${additional}` : included
    })],
    [t.early, PLANS.map((id) => BENEFITS[id].earlyAccessHours ? t.hours : '—')],
    [t.rovs, PLANS.map((id) => id === 'gratis' ? '—' : t.pending)],
  ] as const
  return (
    <article className="editorial configuracoes plan-preview">
      <header className="page-title">
        <h1 id="t">{t.title}</h1>
        <p>{t.intro}</p>
      </header>
      <section className="box box-pad plan-current" aria-labelledby="plan-current-title">
        <div>
          <h2 id="plan-current-title" className="lat-title">{t.current}</h2>
          <p data-account-plan={active ?? undefined}>{active ? labels[active] : t.unavailable}</p>
        </div>
        {active && BENEFITS[active].badge && <span className="plan-badge" aria-label={t.badgePreview} data-plan-badge={active}>{BENEFITS[active].badge}</span>}
      </section>
      {galleryEnabled() && <form action={`/${lang}/configuracoes/galeria`} method="get"><button className="btn btn-calm">{t.gallery}</button></form>}
      {roverBadgeEnabled() && <form action={`/${lang}/configuracoes/selos`} method="get"><button className="btn btn-calm">{lang === 'pt' ? 'Preferência do selo público' : 'Public badge preference'}</button></form>}
      <form className="sub-nav" aria-label={t.plan} action={`/${lang}/configuracoes/beneficios`} method="get">
        {PLANS.map((id) => <button key={id} type="submit" name="plano" value={id} aria-pressed={id === selected}>{labels[id]}</button>)}
      </form>
      <section className="box box-pad">
        <div className="plan-preview-table" tabIndex={0} aria-label={t.title} role="region">
          <table>
            <thead><tr><th scope="col">{t.feature}</th>{PLANS.map((id) => <th key={id} scope="col" data-selected={id === selected}>{labels[id]}</th>)}</tr></thead>
            <tbody>{rows.map(([label, cells]) => <tr key={label}><th scope="row">{label}</th>{cells.map((cell, index) => <td key={PLANS[index]} data-selected={PLANS[index] === selected}>{cell}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </section>
      {active && <section className="box box-pad plan-examples" aria-labelledby="plan-examples-title">
        <h2 id="plan-examples-title" className="lat-title">{t.examples}</h2>
        <dl>
          <div><dt>{t.slots}</dt><dd>{remainingGallerySlots(active, 6) ?? t.unlimited}</dd></div>
          <div><dt>{t.pieces}</dt><dd>{remainingSeasonPieces(active, 2)}</dd></div>
          <div><dt>{t.pose}</dt><dd>{canUsePose(active, 10) ? t.allowed : t.denied}</dd></div>
          <div><dt>{t.drop}</dt><dd>{canAccessDrop(active, { publicAt: 12 * 3_600_000, closesAt: 48 * 3_600_000 }, 0) ? t.allowed : t.denied}</dd></div>
        </dl>
      </section>}
      <p>{t.accessories}</p>
      <p>{t.equal}</p>
      <p className="fine">{t.access}</p>
    </article>
  )
}

import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { isUid } from '@/lib/domain/ids'
import { readPlanEntitlement } from '@/lib/folgali/plan-benefits-server'
import { roverBadgeEnabled } from '@/lib/folgali/rover-badge'
import { currentSessionAccess } from '@/lib/folgali/session'
import { consentOf, hangarRoversOwnedBy, roverBadgePreference, setRoverBadgePreference } from '@/lib/folgali/vault'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

async function save(path: string, form: FormData) {
  'use server'
  const rover = form.get('rover')
  const show = form.get('visivel')
  if (!roverBadgeEnabled() || typeof rover !== 'string' || !isUid(rover) || (show !== 'sim' && show !== 'nao')) notFound()
  const session = await currentSessionAccess()
  if (!session) notFound()
  if (show === 'sim' && (await readPlanEntitlement(session.access)).status !== 'confirmed') redirect(path + '?erro=plano')
  if (!setRoverBadgePreference(rover, session.access.pessoa, session.sid, show === 'sim')) notFound()
  redirect(path)
}

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ erro?: string }> }
export default async function RoverBadgeSettings({ params, searchParams }: Props) {
  const { lang } = await params
  if (!roverBadgeEnabled() || (lang !== 'pt' && lang !== 'en')) notFound()
  const session = await currentSessionAccess()
  if (!session || !consentOf(session.access.pessoa)) notFound()
  const { status } = await readPlanEntitlement(session.access)
  if (status === 'revoked') notFound()
  const rovers = hangarRoversOwnedBy(session.access.pessoa)
  const pt = lang === 'pt'
  const { erro } = await searchParams
  const action = save.bind(null, `/${lang}/configuracoes/selos`)
  return (
    <article className="editorial configuracoes">
      <header className="page-title">
        <h1>{pt ? 'Selo público do rover' : 'Public rover badge'}</h1>
        <p>{pt ? 'Escolha quais perfis públicos podem mostrar o selo do plano vigente.' : 'Choose which public profiles may show the current plan badge.'}</p>
      </header>
      {erro === 'plano' && <p role="alert">{pt ? 'A Rovemark não confirmou o plano agora.' : 'Rovemark could not confirm the plan right now.'}</p>}
      {!rovers.length && <p>{pt ? 'Nenhum rover do Hangar está vinculado.' : 'No Hangar rover is linked.'}</p>}
      <ul className="linked-list">
        {rovers.map((rover) => {
          const visible = Boolean(roverBadgePreference(rover.id))
          return (
            <li key={rover.id} className="box box-pad">
              <div><strong>{rover.nome}</strong> · {visible ? (pt ? 'Autorizado' : 'Allowed') : (pt ? 'Oculto' : 'Hidden')}</div>
              <form action={action}>
                <input type="hidden" name="rover" value={rover.id} />
                <input type="hidden" name="visivel" value={visible ? 'nao' : 'sim'} />
                <button className="btn btn-calm" type="submit">
                  {visible ? (pt ? 'Ocultar selo' : 'Hide badge') : (pt ? 'Exibir selo' : 'Show badge')}
                </button>
              </form>
            </li>
          )
        })}
      </ul>
    </article>
  )
}

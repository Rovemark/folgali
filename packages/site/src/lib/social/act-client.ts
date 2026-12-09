// One door for the screens' gestures and proposals, in the browser. With the Rover Hangar bridge (the demonstration, or the paired
// app) they go to the server actions as before; on the real relay (<html data-ator="pessoa">) the signed-in person signs and publishes
// them herself (src/lib/person/acts.ts). The screens keep one call and one error vocabulary either way.
import { useCallback } from 'react'
import { refreshPage } from './refresh'
import { actAction, proposeAction, type ActResponse, type ProposalResponse } from '@/app/social-actions'
import { actAsPerson, actsAsPerson, proposeAsPerson } from '@/lib/person/acts'
import type { DraftTarget, Fields, SocialType } from '@/lib/domain/social-approval'
import type { ActResult, SocialAct } from './social-client'

export async function act(a: SocialAct): Promise<ActResponse> {
  if (!actsAsPerson()) return actAction(a)
  const r = await actAsPerson(a)
  return r.ok ? { ok: true, resultado: r.resultado as ActResult['resultado'] } : { ok: false, codigo: r.codigo, ...(r.espera === undefined ? {} : { espera: r.espera }) }
}

/** What a proposal became: a draft for the rover (bridge) or an object the person already published (`publicado`, with its id). */
export type ProposalOutcome = ProposalResponse | { ok: true; publicado: { id: string } }

export async function propose(type: SocialType, fields: Fields, destination: DraftTarget | null): Promise<ProposalOutcome> {
  if (!actsAsPerson()) return proposeAction(type, fields, destination)
  const r = await proposeAsPerson(type, fields)
  return r.ok ? { ok: true, publicado: { id: r.id } } : { ok: false, codigo: r.codigo, ...(r.espera === undefined ? {} : { espera: r.espera }) }
}

/**
 * `act` for a component: on the real relay a gesture changes what the server renders (role, members, counts), so a success refreshes
 * the page; with the bridge the server action already revalidates.
 */
export function useAct(): (a: SocialAct) => Promise<ActResponse> {
  return useCallback(async (a: SocialAct) => {
    const r = await act(a)
    if (r.ok && actsAsPerson()) refreshPage()
    return r
  }, [])
}

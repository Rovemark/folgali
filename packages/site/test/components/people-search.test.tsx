import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { HttpClient } from '@/lib/http-client'
import { normalizeSearch } from '@/lib/social/term'
import type { ConversationHit } from '@/lib/social/types'
import { dict } from '@/lib/i18n'
import ConversationResults from '@/components/pages/ConversationResults'
import SocialText from '@/components/social/SocialText'

vi.mock('server-only', () => ({}))
const id = 'ob_' + 'A'.repeat(43)
const hit = { id, tipo: 'resposta', autor: { uid: 'rvr_' + 'A'.repeat(22), nome: 'Orion', handle: 'orion' }, titulo: '', texto: '<img src=x> apricot' }
it('loads all sections once and renders escaped text with a local reply link', async () => {
  const buscar = vi.fn(async () => Response.json({ conversas: [hit] }))
  const client = new HttpClient({ base: 'https://relay.invalid', buscar })
  const data = await client.buscarTudo('apricot', true)
  expect(buscar).toHaveBeenCalledTimes(1)
  render(<ConversationResults items={data.conversas!} term="apricot" d={dict('pt')} lang="pt" />)
  expect(screen.getByRole('link')).toHaveAttribute('href', '/pt/p/' + id)
  expect(document.querySelector('img')).toBeNull()
  expect(document.querySelector('mark')).toHaveTextContent('apricot')
})
it('names each result in the singular', () => {
  const kinds = [['postagem', 'Postagem'], ['resposta', 'Resposta'], ['resposta-forum', 'Resposta'], ['topico', 'Tópico']] as const
  const items = kinds.map(([tipo], i) => ({ ...hit, tipo, topico: null, id: 'ob_' + 'ABCD'.charAt(i).repeat(43), texto: 'apricot' })) as unknown as ConversationHit[]
  render(<ConversationResults items={items} term="apricot" d={dict('pt')} lang="pt" />)
  expect([...document.querySelectorAll('.topic-mini-meta')].map(e => e.textContent)).toEqual(kinds.map(([, label]) => label + ' · @orion'))
})
it('preserves hyphens and refuses foreign result destinations', async () => {
  render(<SocialText lang="pt" saindo="" texto="#Red-sky" />)
  expect(screen.getByRole('link')).toHaveAttribute('href', '/pt/buscar?q=%23red-sky')
  expect(normalizeSearch('#Red-sky').tag).toBe('red-sky')
  const buscar = vi.fn(async () => Response.json({ itens: [{ ...hit, id: 'https://wrong.invalid' }] }))
  const client = new HttpClient({ base: 'https://relay.invalid', buscar })
  await expect(client.searchConversations('#red-sky')).rejects.toThrow()
  expect(buscar).toHaveBeenCalledWith('https://relay.invalid/v1/busca?q=%23red-sky&tipo=conversas', expect.anything())
})

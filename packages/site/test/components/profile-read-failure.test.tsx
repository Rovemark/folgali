import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ProfileEditor from '@/components/person/ProfileEditor'
import { CAUSE_TEXTS } from '@/i18n/person-causes'
import { photoTexts } from '@/i18n/photo'
import { profileTexts } from '@/i18n/profile'
import { legalDict } from '@/lib/legal-i18n'
import { PersonError, personState } from '@/lib/person/client'

vi.mock('@/lib/person/device', async (original) => ({
  ...(await original<typeof import('@/lib/person/device')>()),
  deviceSupported: async () => true,
}))
vi.mock('@/lib/person/client', async (original) => ({
  ...(await original<typeof import('@/lib/person/client')>()),
  personState: vi.fn(),
}))

const t = profileTexts('pt')
const editor = () => <ProfileEditor t={t} pt={photoTexts('pt')} leak={legalDict('pt').vazamento} lang="pt" signIn="/entrar" unsupported="" consentHref="/pt/entrar" uploads />

it('says why when the profile cannot be read, instead of leaving the page empty', async () => {
  vi.mocked(personState).mockRejectedValue(new PersonError(502, 'rovemark'))
  render(editor())

  expect(await screen.findByRole('alert')).toHaveTextContent(CAUSE_TEXTS.pt.rovemark)
})

it('keeps inviting a visitor to sign in', async () => {
  vi.mocked(personState).mockRejectedValue(new PersonError(401, 'sem_sessao'))
  render(editor())

  expect(await screen.findByText(t.signedOutEdit)).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

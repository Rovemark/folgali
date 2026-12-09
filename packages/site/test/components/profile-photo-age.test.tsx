import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ProfileEditor from '@/components/person/ProfileEditor'
import { photoTexts } from '@/i18n/photo'
import { profileTexts } from '@/i18n/profile'
import { legalDict } from '@/lib/legal-i18n'
import { personState } from '@/lib/person/client'

vi.mock('@/lib/person/device', async (original) => ({
  ...(await original<typeof import('@/lib/person/device')>()),
  deviceSupported: async () => true,
}))
vi.mock('@/lib/person/client', async (original) => ({
  ...(await original<typeof import('@/lib/person/client')>()),
  personState: vi.fn(),
}))

const pt = photoTexts('pt')
const t = profileTexts('pt')

it.each([true, false, null])('only offers photo upload when the account reports adult=%s as true', async (adult) => {
  vi.mocked(personState).mockResolvedValue({
    uid: 'rvr_' + 'A'.repeat(22), handle: 'ana', adult, head: null, profile: true, name: 'Ana',
    body: { nome: 'Ana' }, consent: true,
  })
  render(<ProfileEditor t={t} pt={pt} leak={legalDict('pt').vazamento} lang="pt" signIn={null} unsupported="" consentHref="/pt/entrar" uploads />)

  expect(await screen.findByRole('radio', { name: t.portraitPerson })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: t.coverDefault })).toBeInTheDocument()
  if (adult) {
    expect(screen.getByLabelText(pt.uploadPortrait)).toBeInTheDocument()
    expect(screen.getByLabelText(pt.uploadCover)).toBeInTheDocument()
    expect(screen.queryByText(pt.errors.minor)).not.toBeInTheDocument()
  } else {
    expect(screen.queryByLabelText(pt.uploadPortrait)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(pt.uploadCover)).not.toBeInTheDocument()
    expect(screen.getByText(pt.errors.minor)).toBeInTheDocument()
  }
})

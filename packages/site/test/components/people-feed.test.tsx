import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import SignedReadsRetry from '@/components/person/SignedReadsRetry'

const h = vi.hoisted(() => ({ refresh: vi.fn(), storedDevice: vi.fn(), signReadCredential: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/person/device', () => h)
const router = { refresh: h.refresh }
const path = '/v1/linha/seguindo'
const uid = 'rvr_' + 'A'.repeat(22)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('waits for a signed feed before displaying the fallback and refreshes the same page', async () => {
  h.storedDevice.mockResolvedValue({ attestation: { uid }, privateKey: 'key' })
  h.signReadCredential.mockResolvedValue('a=signature')
  const request = vi.fn(async () => Response.json({ refresh: true }))
  vi.stubGlobal('fetch', request)
  render(<SignedReadsRetry paths={[path]} label="Loading"><div>Unavailable</div></SignedReadsRetry>)
  expect(screen.getByRole('status')).toHaveTextContent('Loading')
  expect(screen.queryByText('Unavailable')).toBeNull()
  await waitFor(() => expect(h.refresh).toHaveBeenCalledOnce())
  expect(h.signReadCredential).toHaveBeenCalledWith('key', expect.objectContaining({ uid, path }))
  expect(request).toHaveBeenCalledWith('/api/person/read/render', expect.objectContaining({ method: 'POST' }))
})

it('stops waiting without a local device and never sends an unsigned read', async () => {
  h.storedDevice.mockResolvedValue(null)
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  render(<SignedReadsRetry paths={[path]} label="Loading"><div>Unavailable</div></SignedReadsRetry>)
  await screen.findByText('Unavailable')
  expect(request).not.toHaveBeenCalled()
  expect(h.refresh).not.toHaveBeenCalled()
})

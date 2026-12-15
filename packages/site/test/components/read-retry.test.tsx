import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ReadRetry from '@/components/social/ReadRetry'
import { personState } from '@/lib/person/client'

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('counts down, refreshes once, then stops when the page recovers', () => {
  vi.useFakeTimers()
  const { rerender } = render(<ReadRetry seconds={4} label="Retrying in {n} s." />)
  expect(screen.getByRole('timer')).toHaveTextContent('4 s')
  act(() => vi.advanceTimersByTime(3000))
  expect(screen.getByRole('timer')).toHaveTextContent('1 s')
  expect(router.refresh).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(1000))
  expect(router.refresh).toHaveBeenCalledTimes(1)
  rerender(<h1>Topic</h1>)
  act(() => vi.advanceTimersByTime(10000))
  expect(screen.queryByRole('timer')).toBeNull()
  expect(router.refresh).toHaveBeenCalledTimes(1)
})

it('cancels the timer when leaving the page', () => {
  vi.useFakeTimers()
  const { unmount } = render(<ReadRetry seconds={2} label="{n} s" />)
  unmount()
  act(() => vi.advanceTimersByTime(3000))
  expect(router.refresh).not.toHaveBeenCalled()
})

it('shares only simultaneous profile reads, including when a failure clears', async () => {
  const send = vi.fn(async () => Response.json({ uid: 'demo' }))
  send.mockRejectedValueOnce(new Error('offline'))
  vi.stubGlobal('fetch', send)
  await Promise.allSettled([personState(), personState(), personState()])
  expect(send).toHaveBeenCalledTimes(1)
  expect((await personState()).uid).toBe('demo')
  expect(send).toHaveBeenCalledTimes(2)
})

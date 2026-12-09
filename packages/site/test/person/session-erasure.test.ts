import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { keepAlive } from '@/lib/folgali/session'
import { _forget, deletePerson, readSession, saveSession } from '@/lib/folgali/vault'

vi.mock('server-only', () => ({}))

it('does not restore an erased session when a pending renewal finishes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'session-erasure-qa-'))
  vi.stubEnv('FOLGALI_DATA_DIR', dir)
  try {
    const conf = { api: 'http://127.0.0.1:9911', volta: '', segredo: 'fixture-only-session' }
    const pessoa = 'p_erasure_fixture_renewal'
    const sid = 'fixture-renewal'
    saveSession(sid, { pessoa, nome: 'Conta sintética', fichas: { at: 'fixture-at', rt: 'fixture-rt' }, venceEm: Date.now() }, conf.segredo)
    let respond!: (res: Response) => void
    const fetchFn = vi.fn(() => new Promise<Response>((resolve) => { respond = resolve }))
    const pending = keepAlive(sid, conf, fetchFn)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    deletePerson(pessoa)
    respond(Response.json({
      access_token: 'rmapp_at_fixture', refresh_token: 'rmapp_rt_fixture', expires_in: 900, pessoa: { id: pessoa, nome: 'Conta sintética' },
    }))
    expect(await pending).toBe(false)
    expect(readSession(sid)).toBeNull()
  } finally {
    _forget()
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  }
})

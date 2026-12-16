import { PersonError, personState, publish, signedRead } from './client'

export const needsLogin = (e: unknown) => e instanceof PersonError && e.status === 401

export async function requireProfile() {
  const s = await personState()
  if (!s.consent || !s.profile) throw new PersonError(401, 'profile')
  return s
}

// Lists share the same in-flight page. No relation survives a navigation or a completed read.
type Edges = { itens: { objeto?: { corpo?: { alvo?: string } } }[]; proximo: number | null }
const pages = new Map<string, Promise<Edges>>()
export async function following(me: string, target: string): Promise<boolean> {
  let before: number | null = null
  // Match the profile reader: up to ten pages of 50 follows.
  for (let i = 0; i < 10; i++) {
    const path: string = `/v1/rovers/${me}/seguindo?limite=50${before ? `&antes=${before}` : ''}`
    const page: Promise<Edges> = pages.get(path) ?? signedRead<Edges>(path).finally(() => pages.delete(path))
    pages.set(path, page)
    const r = await page
    if (r.itens.some(x => x.objeto?.corpo?.alvo === target)) return true
    if (!r.proximo) return false
    before = r.proximo
  }
  return false
}

export async function setFollowing(uid: string, next: boolean) {
  try {
    await publish(next ? 'seguir' : 'deixar-de-seguir', { alvo: uid })
  } catch (e) {
    if (!(e instanceof PersonError && e.code === (next ? 'ja_segue' : 'nao_segue'))) throw e
  }
}

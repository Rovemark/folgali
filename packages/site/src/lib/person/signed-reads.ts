import 'server-only'
// Signed reads sent by the device are sealed in its current server session. Each actual read goes back
// to the relay, which rechecks the signature and visibility. A denied attempt suppresses only the retry.
import { cache } from 'react'
import type { NextRequest } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { accessForRender, hasSessionCookie } from '@/lib/folgali/session'
import { issuersReady, knownUid, personFromRovemark } from '@/lib/folgali/issuers'
import { renderReadsOf } from '@/lib/folgali/vault'
import { FEED_PATH, OWN_COMMUNITIES, SIGNED_READS_MAX, isSignable, primarySocialRead } from './signable'

const sessionForPage = cache(() => accessForRender())

function readings(session: Awaited<ReturnType<typeof accessForRender>>, nowS: number) {
  return session ? renderReadsOf(session.sid, session.who.pessoa, session.secret, nowS) : []
}

export async function renderCredentialFromRequest(req: NextRequest, path: string, nowS = Math.floor(Date.now() / 1000)) {
  if (!hasSessionCookie(req) || !isSignable(path)) return undefined
  return readings(await accessForRender(req), nowS).find((r) => r.path === path)?.auth
}

/** What this request learned: the paths it could not read as the person, and the reads still running. */
const requestReads = cache(() => ({ wanted: new Set<string>(), running: new Set<Promise<unknown>>() }))

/** The signed-in person's uid on the network, once per request. Null for a visitor or on any failure. */
const signedInUid = cache(async (): Promise<string | null> => {
  const ready = issuersReady()
  if (!ready) return null
  try {
    const who = (await sessionForPage())?.who
    if (!who) return null
    return knownUid(who.pessoa) ?? (await personFromRovemark(ready.login, who.pessoa, who.at)).uid
  } catch (e) {
    unstable_rethrow(e)
    return null
  }
})

export async function credentialForRead(method: string, path: string, nowS = Math.floor(Date.now() / 1000)): Promise<string | null> {
  if (method !== 'GET' || !isSignable(path)) return null
  try {
    return readings(await sessionForPage(), nowS).find((r) => r.path === path)?.auth ?? null
  } catch (e) {
    // outside a request (build, a background task) there are no cookies: the read goes out as before
    unstable_rethrow(e)
    return null
  }
}

export function noteUnsignedRead(path: string, ok: boolean): void {
  if (!isSignable(path)) return
  if (!ok || FEED_PATH.test(path) || OWN_COMMUNITIES.test(path)) requestReads().wanted.add(path)
}

/** Keeps track of a read still running, so the gate waits for it before deciding what to ask the browser. */
export function trackRead<T>(p: Promise<T>): Promise<T> {
  const running = requestReads().running
  running.add(p)
  void p.then(
    () => running.delete(p),
    () => running.delete(p),
  )
  return p
}

/** The relay paths the browser should sign for this page. Waits for the reads already running (a few rounds, never long). */
export async function pendingSignedReads(nowS = Math.floor(Date.now() / 1000)): Promise<string[]> {
  const state = requestReads()
  for (let i = 0; i < 4 && state.running.size > 0; i++) {
    await Promise.allSettled([...state.running])
    await new Promise((ok) => setTimeout(ok, 0))
  }
  if (state.wanted.size === 0) return []
  const uid = await signedInUid()
  if (!uid) return []
  // the own list of communities only for the signed-in person herself
  const tried = new Set(readings(await sessionForPage(), nowS).map((r) => r.path))
  return [...state.wanted].filter((p) => {
    const own = OWN_COMMUNITIES.exec(p)
    return !tried.has(p) && (!own || own[1] === uid)
  }).slice(0, SIGNED_READS_MAX)
}

/** A 404 sends the same exact path challenge to any signed-in reader who has not tried it. */
export async function notFoundReads(pathname: string, nowS = Math.floor(Date.now() / 1000)): Promise<string[]> {
  const read = primarySocialRead(pathname)
  if (!read) return []
  try {
    const session = await sessionForPage()
    if (!session || readings(session, nowS).some((r) => r.path === read)) return []
    return [read]
  } catch (e) {
    unstable_rethrow(e)
    return []
  }
}

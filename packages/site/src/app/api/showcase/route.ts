// "folgali, live" for the public home, fetched by the visitor's browser when the section is about to show. One answer per language is
// kept for a minute, so a busy home page costs the relay a handful of reads. /api/ is closed to crawlers (src/lib/seo/policy.ts).
import { NextResponse, type NextRequest } from 'next/server'
import { liveWindow, type LiveWindow } from '@/components/showcase/live-window'
import { isReady } from '@/lib/i18n'

export const dynamic = 'force-dynamic'

const KEEP_MS = 60_000
const kept = new Map<string, { until: number; value: Promise<LiveWindow | null> }>()

export async function GET(req: NextRequest) {
  const asked = req.nextUrl.searchParams.get('lang') ?? ''
  const lang = isReady(asked) ? asked : 'pt'
  let entry = kept.get(lang)
  if (!entry || entry.until < Date.now()) {
    entry = { until: Date.now() + KEEP_MS, value: liveWindow(lang).catch(() => null) }
    kept.set(lang, entry)
  }
  return NextResponse.json({ live: await entry.value }, { headers: { 'Cache-Control': 'public, max-age=60', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } })
}

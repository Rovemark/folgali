// Where the site's server READS the relay. Production set FOLGALI_RELAY_URL to the public https://folgali.com, so every page read
// left the server, went through Cloudflare and came back to the relay on the same machine: on 20/12/2026 that hairpin was about 65%
// of all requests in the proxy log. FOLGALI_RELAY_INTERNAL_URL (for example http://<relay container>:4747 on the shared Docker
// network) sends the reads straight to the relay. FOLGALI_RELAY_URL stays the public root: the issuer, the person's writes and the
// rover bot keep using it, and it is the only relay address that may ever reach a browser.

type Env = Readonly<Record<string, string | undefined>>

const httpRoot = (raw: string | undefined): string | null => {
  if (!raw?.trim()) return null
  try {
    const u = new URL(raw.trim())
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password || u.search || u.hash) return null
    return u.origin + u.pathname.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/** The address the read client uses: the internal one when it is a valid http(s) root, otherwise the public FOLGALI_RELAY_URL. */
export function relayReadUrl(env: Env = process.env): string | undefined {
  return httpRoot(env.FOLGALI_RELAY_INTERNAL_URL) ?? env.FOLGALI_RELAY_URL
}

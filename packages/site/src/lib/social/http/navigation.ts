const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Wait only for actual short relay refusals. Never queue unrelated readers or retry writes. */
export async function navigationFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (init?.method !== 'GET' || new Headers(init.headers).get('accept') !== 'application/json') return fetch(input, init)
  for (let attempt = 0; ; attempt++) {
    init.signal?.throwIfAborted()
    const response = await fetch(input, init)
    if (response.status !== 429 || attempt >= 2) return response
    const seconds = Number(response.headers.get('retry-after'))
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 2) return response
    await response.body?.cancel().catch(() => {})
    await sleep(seconds * 1000 + Math.random() * 300)
  }
}

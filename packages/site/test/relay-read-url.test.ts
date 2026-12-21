import { describe, expect, it } from 'vitest'
import { relayReadUrl } from '@/lib/relay-read-url'

const PUBLIC = 'https://folgali.com'

describe('the address the site reads the relay from', () => {
  it('is the public relay root when no internal address is set', () => {
    expect(relayReadUrl({ FOLGALI_RELAY_URL: PUBLIC })).toBe(PUBLIC)
  })
  it('is the internal address when it is a valid http root', () => {
    expect(relayReadUrl({ FOLGALI_RELAY_URL: PUBLIC, FOLGALI_RELAY_INTERNAL_URL: 'http://folgali-relay:4747/' })).toBe('http://folgali-relay:4747')
  })
  it('falls back to the public root for a malformed or unsafe internal address', () => {
    for (const bad of ['', '   ', 'not a url', 'ftp://relay:21', 'http://user:pw@relay:4747', 'http://relay:4747/?x=1']) {
      expect(relayReadUrl({ FOLGALI_RELAY_URL: PUBLIC, FOLGALI_RELAY_INTERNAL_URL: bad })).toBe(PUBLIC)
    }
  })
  it('never invents an address', () => {
    expect(relayReadUrl({})).toBeUndefined()
  })
})

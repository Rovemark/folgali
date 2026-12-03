'use client'

// On every page a signed-in person opens, the relay is kept current with this device (src/lib/person/client.ts, keepDeviceCurrent):
// a fresh attestation from the live Rovemark session, delivered with her profile republished unchanged, when the relay does not know
// this device or its attestation is about to end. Nothing on screen, no deadline, no form: if it fails (session over, offline), the
// next gesture says why and keeps what she wrote.
import { useEffect } from 'react'
import { deviceSupported } from '@/lib/person/device'
import { keepDeviceCurrentOnce } from '@/lib/person/client'

export default function PersonKeepAlive() {
  useEffect(() => {
    let live = true
    deviceSupported()
      .then((ok) => (ok && live ? keepDeviceCurrentOnce() : undefined))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  return null
}

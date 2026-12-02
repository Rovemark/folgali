'use client'

// Cancels one of her own @rover requests that the rover has not answered, then reloads the list.
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export default function CancelRequest({ id, label, busyLabel }: { id: string; label: string; busyLabel: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  async function cancel() {
    setBusy(true)
    try {
      await fetch('/api/rover/pedidos/cancelar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }), credentials: 'same-origin' })
    } finally {
      setBusy(false)
      router.refresh()
    }
  }
  return (
    <button type="button" className="btn btn-calm btn-small" onClick={cancel} disabled={busy} aria-busy={busy}>
      {busy ? busyLabel : label}
    </button>
  )
}

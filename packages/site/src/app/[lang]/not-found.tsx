import { headers } from 'next/headers'
import { Suspense } from 'react'
import PageNotFound from '@/components/PageNotFound'
import SignedReadsGate from '@/components/person/SignedReadsGate'
import { dict, isReady, DEFAULT } from '@/lib/i18n'

export default async function NotFound() {
  const h = await headers()
  const path = h.get('x-pathname') ?? ''
  const segment = path.split('/')[1] ?? ''
  const lang = isReady(segment) ? segment : DEFAULT
  // a closed community answers "not found" to anyone who is not a member: a signed-in member's browser signs the reads and the page
  // comes back (src/lib/person/signable.ts). Visitors and non-members see exactly this page, with the same 404.
  return (
    <div className="signed-reads-wait">
      <Suspense fallback={null}>
        <SignedReadsGate label={dict(lang).comum.carregando} cover pathname={path} />
      </Suspense>
      <PageNotFound lang={lang} />
    </div>
  )
}

// The server half: after the page's reads, the paths of a closed community it could not read as the signed-in person go to the browser,
// which signs them (SignedReadsRetry). Nothing for a visitor, and nothing once every read carried a credential.
import SignedReadsRetry from './SignedReadsRetry'
import { notFoundReads, pendingSignedReads } from '@/lib/person/signed-reads'

export default async function SignedReadsGate({ label, cover = false, pathname }: { label: string; cover?: boolean; pathname?: string }) {
  // the "not found" page knows its first read from the address; a page knows what it could not read
  const paths = pathname !== undefined ? await notFoundReads(pathname) : await pendingSignedReads()
  return paths.length ? <SignedReadsRetry paths={paths} label={label} cover={cover} /> : null
}

// "Write" on the phone: a round button above the bottom tabs, for a signed-in person, that lands on the composer at the top of the
// feed (#escrever) with the cursor in it. Hidden from the tablet up, where the composer is in view.
import Link from 'next/link'
import { IcPen } from '@/components/folgali/Icons'

export default function WriteButton({ lang, label }: { lang: string; label: string }) {
  return (
    <Link href={`/${lang}/linha#escrever`} className="write-fab" aria-label={label} title={label}>
      <IcPen width={26} height={26} />
    </Link>
  )
}

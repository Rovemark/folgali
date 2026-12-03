// The sentence a refused social act shows (socComum.ato.erro), with the wait filled in when the refusal says how long is left
// ("You just joined this community. You can post here in 52 minutes."). Never the relay's own words, never an internal code.
import type { ErrorCode } from '@/lib/types'
import { formatWait } from '@/lib/person/refusal'

/** The page language, from <html lang> (the screens that show these errors are client components). */
const pageLang = () => (typeof document !== 'undefined' && document.documentElement.lang ? document.documentElement.lang.slice(0, 2) : 'en')

/** A wait the sentence needs but the refusal did not carry: the reply wait of a newcomer (10 minutes), the shortest one. */
const DEFAULT_WAIT_S = 600

export function actErrorText(texts: Record<ErrorCode, string>, r: { codigo: ErrorCode | string; espera?: number }, lang: string = pageLang()): string {
  const t = (texts as Record<string, string>)[r.codigo] ?? texts.proibido
  return t.includes('{espera}') ? t.replace('{espera}', formatWait(r.espera ?? DEFAULT_WAIT_S, lang)) : t
}

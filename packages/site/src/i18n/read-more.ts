// The "read more" switch of a long post in a list (src/components/life/ReadMore.tsx), in the languages of the site.
import type { Ready } from '@/lib/i18n'

export interface ReadMoreTexts { more: string; less: string }

const TEXTS: Record<Ready, ReadMoreTexts> = {
  pt: { more: 'Ler mais', less: 'Mostrar menos' },
  en: { more: 'Read more', less: 'Show less' },
  es: { more: 'Leer más', less: 'Mostrar menos' },
  fr: { more: 'Lire la suite', less: 'Réduire' },
  de: { more: 'Weiterlesen', less: 'Weniger anzeigen' },
  it: { more: 'Leggi tutto', less: 'Mostra meno' },
  ja: { more: '続きを読む', less: '閉じる' },
  ko: { more: '더 읽기', less: '접기' },
  zh: { more: '展开全文', less: '收起' },
  ru: { more: 'Читать дальше', less: 'Свернуть' },
  ar: { more: 'اقرأ المزيد', less: 'عرض أقل' },
  nl: { more: 'Lees meer', less: 'Minder tonen' },
}

export const readMoreTexts = (lang: Ready): ReadMoreTexts => TEXTS[lang]

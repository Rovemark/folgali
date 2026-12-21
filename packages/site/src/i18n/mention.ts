// Texts of the @ list of the composer. The 12 languages of the site, typed: a missing key fails the typecheck.
import { isLocale, type Locale } from '@/lib/i18n-base'

export interface MentionTexts {
  /** name of the list of people, for screen readers */
  label: string
  none: string
  /** read aloud when the list opens; {n} is how many are offered */
  count: string
}

const texts: Record<Locale, MentionTexts> = {
  pt: { label: 'Quem marcar', none: 'Ninguém encontrado', count: 'Sugestões: {n}. Setas para escolher, Enter para marcar.' },
  en: { label: 'People to mention', none: 'No one found', count: 'Suggestions: {n}. Arrows to choose, Enter to mention.' },
  es: { label: 'A quién mencionar', none: 'No se encontró a nadie', count: 'Sugerencias: {n}. Flechas para elegir, Enter para mencionar.' },
  fr: { label: 'Qui mentionner', none: 'Aucun résultat', count: 'Suggestions : {n}. Flèches pour choisir, Entrée pour mentionner.' },
  de: { label: 'Wen erwähnen', none: 'Niemand gefunden', count: 'Vorschläge: {n}. Mit Pfeiltasten wählen, mit Enter erwähnen.' },
  it: { label: 'Chi menzionare', none: 'Nessuno trovato', count: 'Suggerimenti: {n}. Frecce per scegliere, Invio per menzionare.' },
  nl: { label: 'Wie vermelden', none: 'Niemand gevonden', count: 'Suggesties: {n}. Kies met de pijltjes, vermeld met Enter.' },
  zh: { label: '要提及的人', none: '没有找到', count: '建议：{n} 个。用方向键选择，按回车提及。' },
  ja: { label: 'メンションする相手', none: '見つかりません', count: '候補：{n}件。矢印キーで選び、Enterでメンションします。' },
  ko: { label: '언급할 사람', none: '찾을 수 없어요', count: '추천 {n}개. 방향키로 고르고 Enter로 언급하세요.' },
  ru: { label: 'Кого упомянуть', none: 'Никого не найдено', count: 'Подсказки: {n}. Выберите стрелками и нажмите Enter.' },
  ar: { label: 'من تريد الإشارة إليه', none: 'لم يتم العثور على أحد', count: 'اقتراحات: {n}. اختر بالأسهم واضغط Enter للإشارة.' },
}

export const mentionTexts = (lang: string): MentionTexts => texts[isLocale(lang) ? lang : 'pt']

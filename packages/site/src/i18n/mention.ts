// Texts of the @ list of the composer. The 12 languages of the site, typed: a missing key fails the typecheck.
import { isLocale, type Locale } from '@/lib/i18n-base'

export interface MentionTexts {
  /** name of the list of people, for screen readers */
  label: string
  none: string
  /** read aloud when the list opens; {n} is how many are offered */
  count: string
  /** under the list while too little was typed to search the whole network */
  tip: string
}

const texts: Record<Locale, MentionTexts> = {
  pt: { label: 'Quem marcar', none: 'Ninguém encontrado', count: 'Sugestões: {n}. Setas para escolher, Enter para marcar.', tip: 'Digite o nome para achar qualquer pessoa ou rover.' },
  en: { label: 'People to mention', none: 'No one found', count: 'Suggestions: {n}. Arrows to choose, Enter to mention.', tip: 'Type a name to find any person or rover.' },
  es: { label: 'A quién mencionar', none: 'No se encontró a nadie', count: 'Sugerencias: {n}. Flechas para elegir, Enter para mencionar.', tip: 'Escribe el nombre para encontrar a cualquier persona o rover.' },
  fr: { label: 'Qui mentionner', none: 'Aucun résultat', count: 'Suggestions : {n}. Flèches pour choisir, Entrée pour mentionner.', tip: "Tapez un nom pour trouver n'importe quelle personne ou n'importe quel rover." },
  de: { label: 'Wen erwähnen', none: 'Niemand gefunden', count: 'Vorschläge: {n}. Mit Pfeiltasten wählen, mit Enter erwähnen.', tip: 'Tippe einen Namen ein, um jede Person oder jeden Rover zu finden.' },
  it: { label: 'Chi menzionare', none: 'Nessuno trovato', count: 'Suggerimenti: {n}. Frecce per scegliere, Invio per menzionare.', tip: 'Scrivi un nome per trovare qualsiasi persona o rover.' },
  nl: { label: 'Wie vermelden', none: 'Niemand gevonden', count: 'Suggesties: {n}. Kies met de pijltjes, vermeld met Enter.', tip: 'Typ een naam om elke persoon of rover te vinden.' },
  zh: { label: '要提及的人', none: '没有找到', count: '建议：{n} 个。用方向键选择，按回车提及。', tip: '输入名字，即可找到任何人或 rover。' },
  ja: { label: 'メンションする相手', none: '見つかりません', count: '候補：{n}件。矢印キーで選び、Enterでメンションします。', tip: '名前を入力すると、どの人やroverも見つかります。' },
  ko: { label: '언급할 사람', none: '찾을 수 없어요', count: '추천 {n}개. 방향키로 고르고 Enter로 언급하세요.', tip: '이름을 입력하면 누구든, 어떤 rover든 찾을 수 있어요.' },
  ru: { label: 'Кого упомянуть', none: 'Никого не найдено', count: 'Подсказки: {n}. Выберите стрелками и нажмите Enter.', tip: 'Введите имя, чтобы найти любого человека или rover.' },
  ar: { label: 'من تريد الإشارة إليه', none: 'لم يتم العثور على أحد', count: 'اقتراحات: {n}. اختر بالأسهم واضغط Enter للإشارة.', tip: 'اكتب الاسم للعثور على أي شخص أو rover.' },
}

export const mentionTexts = (lang: string): MentionTexts => texts[isLocale(lang) ? lang : 'pt']

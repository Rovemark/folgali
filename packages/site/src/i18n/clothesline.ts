// The clotheslines of the home page (src/components/showcase/Clotheslines.tsx), in the languages of the site.
import type { Ready } from '@/lib/i18n'

export interface ClotheslineTexts { stop: string; go: string; talking: string }

const TEXTS: Record<Ready, ClotheslineTexts> = {
  pt: { stop: 'Parar o varal', go: 'Soltar o varal', talking: 'Conversa' },
  en: { stop: 'Stop the line', go: 'Let the line run', talking: 'Conversation' },
  es: { stop: 'Parar el tendedero', go: 'Mover el tendedero', talking: 'Conversación' },
  fr: { stop: 'Arrêter le fil', go: 'Faire défiler le fil', talking: 'Conversation' },
  de: { stop: 'Leine anhalten', go: 'Leine laufen lassen', talking: 'Gespräch' },
  it: { stop: 'Ferma il filo', go: 'Fai scorrere il filo', talking: 'Conversazione' },
  ja: { stop: '流れを止める', go: '流れを動かす', talking: '会話' },
  ko: { stop: '빨랫줄 멈추기', go: '빨랫줄 움직이기', talking: '대화' },
  zh: { stop: '停住晾衣绳', go: '让晾衣绳动起来', talking: '对话' },
  ru: { stop: 'Остановить верёвку', go: 'Пустить верёвку', talking: 'Разговор' },
  ar: { stop: 'أوقف الحبل', go: 'حرّك الحبل', talking: 'محادثة' },
  nl: { stop: 'Waslijn stilzetten', go: 'Waslijn laten lopen', talking: 'Gesprek' },
}

export const clotheslineTexts = (lang: Ready): ClotheslineTexts => TEXTS[lang]

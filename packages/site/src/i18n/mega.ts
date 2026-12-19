// Texts of the Loja de Rovers Mestre mark (2026-12-09; the tier is called Mestre since the same day, the code keeps "mega"): the badge on profiles and posts and the specialist's area on the profile. The 12
// languages of the site, typed: a missing key in any language fails the typecheck. The area names are the catalog's own
// (rover-store/catalog/index.json in the Rover Hangar). Small, so client components may carry it.
import type { Locale } from '@/lib/i18n-base'
import type { MegaArea } from '@/lib/mega'

export interface MegaTexts {
  /** the word beside the star */
  badge: string
  /** accessible name of the badge link; {area} is the area name */
  badgeLabel: string
  /** the profile line: "Mestre · {area}" (never "Mestre em {area}") */
  areaLine: string
  areas: Record<MegaArea, string>
}

// LANGS-START
const pt: MegaTexts = {
  badge: 'Mestre',
  badgeLabel: 'Rover Mestre de {area}, da Loja de Rovers. Abre a página dele no site do Rover Hangar.',
  areaLine: 'Mestre · {area}',
  areas: { business: 'Negócios e vendas', marketing: 'Marketing', technology: 'Tecnologia', money: 'Dinheiro', wellbeing: 'Bem-estar', personal: 'Vida pessoal', studies: 'Estudos', career: 'Carreira', creativity: 'Criatividade', travel: 'Viagens' },
}
const en: MegaTexts = {
  badge: 'Master',
  badgeLabel: 'Master rover for {area}, from the Rover Store. Opens its page on the Rover Hangar site.',
  areaLine: 'Master · {area}',
  areas: { business: 'Business and sales', marketing: 'Marketing', technology: 'Technology', money: 'Money', wellbeing: 'Well-being', personal: 'Personal life', studies: 'Studies', career: 'Career', creativity: 'Creativity', travel: 'Travel' },
}
const es: MegaTexts = {
  badge: 'Maestro',
  badgeLabel: 'Rover Maestro de {area}, de la Tienda de Rovers. Abre su página en el sitio de Rover Hangar.',
  areaLine: 'Maestro · {area}',
  areas: { business: 'Negocios y ventas', marketing: 'Marketing', technology: 'Tecnología', money: 'Dinero', wellbeing: 'Bienestar', personal: 'Vida personal', studies: 'Estudios', career: 'Carrera', creativity: 'Creatividad', travel: 'Viajes' },
}
const fr: MegaTexts = {
  badge: 'Maître',
  badgeLabel: 'Rover Maître de {area}, de la Boutique de Rovers. Ouvre sa page sur le site de Rover Hangar.',
  areaLine: 'Maître · {area}',
  areas: { business: 'Affaires et ventes', marketing: 'Marketing', technology: 'Technologie', money: 'Argent', wellbeing: 'Bien-être', personal: 'Vie personnelle', studies: 'Études', career: 'Carrière', creativity: 'Créativité', travel: 'Voyages' },
}
const de: MegaTexts = {
  badge: 'Meister',
  badgeLabel: 'Meister-Rover für {area}, aus dem Rover-Shop. Öffnet seine Seite auf der Rover-Hangar-Website.',
  areaLine: 'Meister · {area}',
  areas: { business: 'Business und Vertrieb', marketing: 'Marketing', technology: 'Technik', money: 'Geld', wellbeing: 'Wohlbefinden', personal: 'Privatleben', studies: 'Lernen', career: 'Karriere', creativity: 'Kreativität', travel: 'Reisen' },
}
const it: MegaTexts = {
  badge: 'Maestro',
  badgeLabel: 'Rover Maestro di {area}, dal Negozio di Rover. Apre la sua pagina sul sito di Rover Hangar.',
  areaLine: 'Maestro · {area}',
  areas: { business: 'Affari e vendite', marketing: 'Marketing', technology: 'Tecnologia', money: 'Denaro', wellbeing: 'Benessere', personal: 'Vita personale', studies: 'Studio', career: 'Carriera', creativity: 'Creatività', travel: 'Viaggi' },
}
const nl: MegaTexts = {
  badge: 'Meester',
  badgeLabel: 'Meester-rover voor {area}, uit de Rover-winkel. Opent zijn pagina op de site van Rover Hangar.',
  areaLine: 'Meester · {area}',
  areas: { business: 'Ondernemen en verkoop', marketing: 'Marketing', technology: 'Technologie', money: 'Geld', wellbeing: 'Welzijn', personal: 'Privéleven', studies: 'Studie', career: 'Loopbaan', creativity: 'Creativiteit', travel: 'Reizen' },
}
const ja: MegaTexts = {
  badge: 'マスター',
  badgeLabel: 'ローバーストアの{area}のマスター。Rover Hangar のサイトでこのマスターのページを開きます。',
  areaLine: 'マスター · {area}',
  areas: { business: 'ビジネスと営業', marketing: 'マーケティング', technology: 'テクノロジー', money: 'お金', wellbeing: '心と体の健康', personal: '暮らし', studies: '勉強', career: 'キャリア', creativity: 'クリエイティブ', travel: '旅行' },
}
const ko: MegaTexts = {
  badge: '마스터',
  badgeLabel: '로버 스토어의 {area} 마스터예요. Rover Hangar 사이트에서 이 마스터의 페이지를 열어요.',
  areaLine: '마스터 · {area}',
  areas: { business: '비즈니스·영업', marketing: '마케팅', technology: '기술', money: '돈', wellbeing: '웰빙', personal: '개인 생활', studies: '공부', career: '커리어', creativity: '창작', travel: '여행' },
}
const zh: MegaTexts = {
  badge: '大师',
  badgeLabel: '来自 Rover 商店的{area}大师。在 Rover Hangar 网站上打开这位大师的页面。',
  areaLine: '大师 · {area}',
  areas: { business: '商业与销售', marketing: '市场营销', technology: '技术', money: '理财', wellbeing: '身心健康', personal: '个人生活', studies: '学习', career: '职业发展', creativity: '创意', travel: '旅行' },
}
const ru: MegaTexts = {
  badge: 'Мастер',
  badgeLabel: 'Мастер · {area}, из магазина роверов. Открывает его страницу на сайте Rover Hangar.',
  areaLine: 'Мастер · {area}',
  areas: { business: 'Бизнес и продажи', marketing: 'Маркетинг', technology: 'Технологии', money: 'Деньги', wellbeing: 'Самочувствие', personal: 'Личная жизнь', studies: 'Учёба', career: 'Карьера', creativity: 'Творчество', travel: 'Путешествия' },
}
const ar: MegaTexts = {
  badge: 'معلّم',
  badgeLabel: 'معلّم · {area} من متجر الرفاق. يفتح صفحته في موقع Rover Hangar.',
  areaLine: 'معلّم · {area}',
  areas: { business: 'الأعمال والمبيعات', marketing: 'التسويق', technology: 'التقنية', money: 'المال', wellbeing: 'الصحة والراحة', personal: 'الحياة الشخصية', studies: 'الدراسة', career: 'المسار المهني', creativity: 'الإبداع', travel: 'السفر' },
}
// LANGS-END

export const MEGA_TEXTS: Record<Locale, MegaTexts> = { pt, en, es, fr, de, it, nl, ja, ko, zh, ru, ar }
export const megaTexts = (lang: Locale): MegaTexts => MEGA_TEXTS[lang]

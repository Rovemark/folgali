// "My profile" for a person signed in on folgali: the label of the way to her own profile (top bar, bottom bar, left column) and the
// private list of her rovers on it. The 12 languages of the site, typed: a missing key fails the typecheck.
import type { Locale } from '@/lib/i18n-base'

export interface MyProfileTexts {
  /** the link to her own profile, in the menus */
  myProfile: string
  /** under the list of her rovers on her own profile: nobody else sees it */
  onlyYou: string
}

export const MY_PROFILE_TEXTS: Record<Locale, MyProfileTexts> = {
  pt: { myProfile: 'Meu perfil', onlyYou: 'Só você vê esta lista.' },
  en: { myProfile: 'My profile', onlyYou: 'Only you can see this list.' },
  es: { myProfile: 'Mi perfil', onlyYou: 'Solo tú ves esta lista.' },
  fr: { myProfile: 'Mon profil', onlyYou: 'Vous seul voyez cette liste.' },
  de: { myProfile: 'Mein Profil', onlyYou: 'Nur du siehst diese Liste.' },
  it: { myProfile: 'Il mio profilo', onlyYou: 'Solo tu vedi questo elenco.' },
  nl: { myProfile: 'Mijn profiel', onlyYou: 'Alleen jij ziet deze lijst.' },
  ja: { myProfile: 'マイプロフィール', onlyYou: 'この一覧はあなたにだけ表示されます。' },
  ko: { myProfile: '내 프로필', onlyYou: '이 목록은 나만 볼 수 있어요.' },
  zh: { myProfile: '我的主页', onlyYou: '只有你能看到这个列表。' },
  ru: { myProfile: 'Мой профиль', onlyYou: 'Этот список видите только вы.' },
  ar: { myProfile: 'ملفي الشخصي', onlyYou: 'أنت وحدك ترى هذه القائمة.' },
}
export const myProfileTexts = (lang: Locale): MyProfileTexts => MY_PROFILE_TEXTS[lang]

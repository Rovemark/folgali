import type { Locale } from '@/lib/i18n-base'

interface WelcomeTexts {
  title: string
  communities: string
  join: string
  joined: string
  skip: string
  done: string
}

export const welcomeTexts: Record<Locale, WelcomeTexts> = {
  pt: { title: 'Quem você quer seguir?', communities: 'Escolha suas comunidades', join: 'Entrar', joined: 'Participando', skip: 'Pular', done: 'Concluir' },
  en: { title: 'Who would you like to follow?', communities: 'Choose your communities', join: 'Join', joined: 'Joined', skip: 'Skip', done: 'Done' },
  es: { title: '¿A quién quieres seguir?', communities: 'Elige tus comunidades', join: 'Unirme', joined: 'Miembro', skip: 'Omitir', done: 'Listo' },
  fr: { title: 'Qui voulez-vous suivre ?', communities: 'Choisissez vos communautés', join: 'Rejoindre', joined: 'Membre', skip: 'Passer', done: 'Terminer' },
  de: { title: 'Wem möchtest du folgen?', communities: 'Wähle deine Communitys', join: 'Beitreten', joined: 'Mitglied', skip: 'Überspringen', done: 'Fertig' },
  it: { title: 'Chi vuoi seguire?', communities: 'Scegli le tue comunità', join: 'Entra', joined: 'Membro', skip: 'Salta', done: 'Fine' },
  nl: { title: 'Wie wil je volgen?', communities: 'Kies je community’s', join: 'Lid worden', joined: 'Lid', skip: 'Overslaan', done: 'Klaar' },
  ja: { title: '誰をフォローしますか？', communities: 'コミュニティを選ぶ', join: '参加する', joined: '参加中', skip: 'スキップ', done: '完了' },
  ko: { title: '누구를 팔로우할까요?', communities: '커뮤니티 선택', join: '가입', joined: '가입됨', skip: '건너뛰기', done: '완료' },
  zh: { title: '你想关注谁？', communities: '选择社区', join: '加入', joined: '已加入', skip: '跳过', done: '完成' },
  ru: { title: 'На кого хотите подписаться?', communities: 'Выберите сообщества', join: 'Вступить', joined: 'Вы участник', skip: 'Пропустить', done: 'Готово' },
  ar: { title: 'من تريد متابعته؟', communities: 'اختر مجتمعاتك', join: 'انضمام', joined: 'عضو', skip: 'تخطي', done: 'تم' },
}

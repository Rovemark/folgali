import type { Locale } from '@/lib/i18n-base'

// One search result is one thing, so these are the singular names (the tab and profile headings are plural).
export const hitKinds: Record<Locale, { post: string; reply: string; topic: string }> = {
  pt: { post: 'Postagem', reply: 'Resposta', topic: 'Tópico' },
  en: { post: 'Post', reply: 'Reply', topic: 'Topic' },
  es: { post: 'Publicación', reply: 'Respuesta', topic: 'Tema' },
  fr: { post: 'Publication', reply: 'Réponse', topic: 'Sujet' },
  de: { post: 'Beitrag', reply: 'Antwort', topic: 'Thema' },
  it: { post: 'Post', reply: 'Risposta', topic: 'Argomento' },
  nl: { post: 'Post', reply: 'Reactie', topic: 'Topic' },
  ja: { post: '投稿', reply: '返信', topic: 'トピック' },
  ko: { post: '게시물', reply: '답글', topic: '토픽' },
  zh: { post: '帖子', reply: '回复', topic: '话题' },
  ru: { post: 'Публикация', reply: 'Ответ', topic: 'Тема' },
  ar: { post: 'منشور', reply: 'رد', topic: 'موضوع' },
}

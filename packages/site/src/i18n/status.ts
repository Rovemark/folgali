// The friendly part of /status: one sentence that says whether the relay answered, what it has turned on and where the technical detail
// is. The 12 languages, typed. The technical labels stay in institutional.<language>.json.
import type { Locale } from '@/lib/i18n-base'

export interface StatusTexts {
  working: string
  /** Only what the page really knows: the client may reuse a reading for up to 60 seconds (MAX_STALE_MS in http-client.ts). */
  answered: string
  silent: string
  on: string
  detail: string
}

const TEXTS: Record<Locale, StatusTexts> = {
  pt: { working: 'Tudo funcionando', answered: 'O relé respondeu à última leitura, feita há no máximo um minuto.', silent: 'O relé não respondeu', on: 'O que está ligado', detail: 'Detalhes técnicos' },
  en: { working: 'All working', answered: 'The relay answered the last reading, made at most a minute ago.', silent: 'The relay did not answer', on: 'What is on', detail: 'Technical details' },
  es: { working: 'Todo funciona', answered: 'El relé respondió a la última lectura, hecha hace un minuto como máximo.', silent: 'El relé no respondió', on: 'Qué está activado', detail: 'Detalles técnicos' },
  fr: { working: 'Tout fonctionne', answered: 'Le relais a répondu à la dernière lecture, faite il y a une minute au plus.', silent: 'Le relais n’a pas répondu', on: 'Ce qui est activé', detail: 'Détails techniques' },
  de: { working: 'Alles funktioniert', answered: 'Das Relay hat auf die letzte Abfrage geantwortet, die höchstens eine Minute her ist.', silent: 'Das Relay hat nicht geantwortet', on: 'Was eingeschaltet ist', detail: 'Technische Details' },
  it: { working: 'Tutto funziona', answered: 'Il relay ha risposto all’ultima lettura, fatta al massimo un minuto fa.', silent: 'Il relay non ha risposto', on: 'Che cosa è attivo', detail: 'Dettagli tecnici' },
  nl: { working: 'Alles werkt', answered: 'Het relay antwoordde op de laatste controle, hooguit een minuut geleden.', silent: 'Het relay antwoordde niet', on: 'Wat aanstaat', detail: 'Technische details' },
  ru: { working: 'Всё работает', answered: 'Релей ответил на последний запрос, сделанный не более минуты назад.', silent: 'Релей не ответил', on: 'Что включено', detail: 'Технические подробности' },
  ar: { working: 'كل شيء يعمل', answered: 'أجاب الريلاي عن آخر قراءة، ولم يمضِ عليها أكثر من دقيقة.', silent: 'لم يجب الريلاي', on: 'ما هو مفعّل', detail: 'تفاصيل تقنية' },
  zh: { working: '一切正常', answered: 'relay 响应了最近一次读取，距今不超过一分钟。', silent: 'relay 没有响应', on: '已开启的功能', detail: '技术细节' },
  ja: { working: 'すべて正常です', answered: 'リレーは直近の確認に応答しました。確認は1分以内のものです。', silent: 'リレーが応答しませんでした', on: '有効な機能', detail: '技術的な詳細' },
  ko: { working: '모두 정상이에요', answered: '릴레이가 가장 최근 확인에 응답했어요. 길어도 1분 이내의 확인이에요.', silent: '릴레이가 응답하지 않았어요', on: '켜져 있는 기능', detail: '기술 세부 정보' },
}

export const statusTexts = (lang: Locale): StatusTexts => TEXTS[lang]

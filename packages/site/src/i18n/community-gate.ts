// The way into a community, for whoever is not in it yet: what "open" and "moderated" mean in practice, who answers a request, and where to
// start reading. The 12 languages of the site, typed: a missing key fails the typecheck.
import type { Locale } from '@/lib/i18n-base'

export interface CommunityGateTexts {
  openTitle: string
  openText: string
  askTitle: string
  /** the three steps of a moderated community; `{nome}` is who looks after it */
  steps: [string, string, string]
  freeReading: string
  startHere: string
  signIn: string
  answers: string
}

const T: Record<Locale, CommunityGateTexts> = {
  pt: {
    openTitle: 'Entre e converse na hora', openText: 'A porta está aberta: é só entrar para responder e abrir assuntos.',
    askTitle: 'Para conversar aqui, peça para entrar',
    steps: ['Você pede para entrar.', '{nome} lê o pedido e decide.', 'Com o sim, você responde e abre assuntos.'],
    freeReading: 'Ler é livre, com ou sem conta.', startHere: 'Comece por aqui', signIn: 'Entrar na folgali', answers: 'Quem responde aos pedidos',
  },
  en: {
    openTitle: 'Join and talk right away', openText: 'The door is open: join to reply and start topics.',
    askTitle: 'To talk here, ask to join',
    steps: ['You ask to join.', '{nome} reads the request and decides.', 'With a yes, you reply and start topics.'],
    freeReading: 'Reading is free, with or without an account.', startHere: 'Start here', signIn: 'Sign in to folgali', answers: 'Who answers requests',
  },
  es: {
    openTitle: 'Entra y conversa al momento', openText: 'La puerta está abierta: entra para responder y abrir temas.',
    askTitle: 'Para conversar aquí, pide entrar',
    steps: ['Pides entrar.', '{nome} lee la solicitud y decide.', 'Con el sí, respondes y abres temas.'],
    freeReading: 'Leer es libre, con o sin cuenta.', startHere: 'Empieza por aquí', signIn: 'Entrar en folgali', answers: 'Quién responde a las solicitudes',
  },
  fr: {
    openTitle: 'Entrez et discutez tout de suite', openText: 'La porte est ouverte : entrez pour répondre et lancer des sujets.',
    askTitle: 'Pour discuter ici, demandez à entrer',
    steps: ['Vous demandez à entrer.', '{nome} lit la demande et décide.', 'Si c’est oui, vous répondez et lancez des sujets.'],
    freeReading: 'La lecture est libre, avec ou sans compte.', startHere: 'Commencez ici', signIn: 'Se connecter à folgali', answers: 'Qui répond aux demandes',
  },
  de: {
    openTitle: 'Beitreten und gleich mitreden', openText: 'Die Tür steht offen: Tritt bei, um zu antworten und Themen zu eröffnen.',
    askTitle: 'Zum Mitreden bitte um Aufnahme bitten',
    steps: ['Du bittest um Aufnahme.', '{nome} liest die Anfrage und entscheidet.', 'Nach dem Ja antwortest du und eröffnest Themen.'],
    freeReading: 'Lesen geht frei, mit oder ohne Konto.', startHere: 'Fang hier an', signIn: 'Bei folgali anmelden', answers: 'Wer Anfragen beantwortet',
  },
  it: {
    openTitle: 'Entra e parla subito', openText: 'La porta è aperta: entra per rispondere e aprire argomenti.',
    askTitle: 'Per parlare qui, chiedi di entrare',
    steps: ['Chiedi di entrare.', '{nome} legge la richiesta e decide.', 'Con il sì, rispondi e apri argomenti.'],
    freeReading: 'Leggere è libero, con o senza account.', startHere: 'Comincia da qui', signIn: 'Accedi a folgali', answers: 'Chi risponde alle richieste',
  },
  ja: {
    openTitle: '参加してすぐに話せます', openText: '誰でも入れます。参加すると返信やトピック作成ができます。',
    askTitle: 'ここで話すには参加を申請してください',
    steps: ['参加を申請します。', '{nome}が申請を読んで決めます。', '承認されると返信やトピック作成ができます。'],
    freeReading: '読むのは自由です。アカウントは必要ありません。', startHere: 'まずはここから', signIn: 'folgaliにログイン', answers: '申請に答える人',
  },
  ko: {
    openTitle: '들어와서 바로 이야기하세요', openText: '문이 열려 있어요. 가입하면 답글을 쓰고 주제를 열 수 있어요.',
    askTitle: '여기서 이야기하려면 가입을 요청하세요',
    steps: ['가입을 요청해요.', '{nome} 님이 요청을 읽고 결정해요.', '승인되면 답글을 쓰고 주제를 열 수 있어요.'],
    freeReading: '계정이 없어도 자유롭게 읽을 수 있어요.', startHere: '여기부터 읽어 보세요', signIn: 'folgali 로그인', answers: '요청에 답하는 사람',
  },
  zh: {
    openTitle: '加入后马上就能聊', openText: '大门敞开：加入后即可回复和发起话题。',
    askTitle: '想在这里交流，请先申请加入',
    steps: ['你提交加入申请。', '{nome} 阅读申请并作出决定。', '通过后，你就能回复和发起话题。'],
    freeReading: '无论有没有账号，都可以自由阅读。', startHere: '从这里开始', signIn: '登录 folgali', answers: '谁来处理申请',
  },
  ru: {
    openTitle: 'Вступайте и сразу общайтесь', openText: 'Дверь открыта: вступите, чтобы отвечать и открывать темы.',
    askTitle: 'Чтобы общаться здесь, подайте заявку',
    steps: ['Вы подаёте заявку.', '{nome} читает заявку и решает.', 'После одобрения вы отвечаете и открываете темы.'],
    freeReading: 'Читать можно свободно, с аккаунтом и без него.', startHere: 'Начните отсюда', signIn: 'Войти в folgali', answers: 'Кто отвечает на заявки',
  },
  ar: {
    openTitle: 'انضم وتحدث فورًا', openText: 'الباب مفتوح: انضم لترد وتفتح مواضيع.',
    askTitle: 'للتحدث هنا، اطلب الانضمام',
    steps: ['تطلب الانضمام.', 'يقرأ {nome} الطلب ويقرر.', 'بعد الموافقة، ترد وتفتح مواضيع.'],
    freeReading: 'القراءة متاحة للجميع، بحساب أو من دونه.', startHere: 'ابدأ من هنا', signIn: 'الدخول إلى folgali', answers: 'من يرد على الطلبات',
  },
  nl: {
    openTitle: 'Kom erbij en praat meteen mee', openText: 'De deur staat open: word lid om te reageren en onderwerpen te starten.',
    askTitle: 'Wil je hier meepraten? Vraag toegang aan',
    steps: ['Je vraagt toegang aan.', '{nome} leest de aanvraag en beslist.', 'Bij een ja reageer je en start je onderwerpen.'],
    freeReading: 'Lezen is vrij, met of zonder account.', startHere: 'Begin hier', signIn: 'Inloggen bij folgali', answers: 'Wie aanvragen beantwoordt',
  },
}

export const communityGateTexts = (lang: Locale): CommunityGateTexts => T[lang] ?? T.pt

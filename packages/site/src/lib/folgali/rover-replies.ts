// What @rover says in public (docs/ROVER-HANDLE.md, section 5): the short default when the person's rover delivered without a text of
// its own, the invitation for whoever marks @rover without a rover in the Hangar, and the check of the text a rover sends to be published.
// Three ways to say each thing per language, so the thread does not read like the same ad over and over. Never a link, never a name,
// never anything about the request itself.
import { findLeaks } from '@/lib/leak-detector'

type Lang = 'pt' | 'en' | 'es' | 'fr' | 'de' | 'it' | 'nl' | 'zh' | 'ja' | 'ko' | 'ru' | 'ar'

export const ACK_TEXTS: Readonly<Record<Lang, readonly string[]>> = Object.freeze({
  pt: ['Mandei pro seu rover.', 'Seu rover já recebeu o pedido.', 'Entregue ao seu rover. A resposta chega em privado.'],
  en: ['Sent it to your rover.', 'Your rover has the request.', 'Delivered to your rover. The answer comes in private.'],
  es: ['Se lo pasé a tu rover.', 'Tu rover ya recibió el pedido.', 'Entregado a tu rover. La respuesta llega en privado.'],
  fr: ['Transmis à ton rover.', 'Ton rover a bien reçu la demande.', 'Remis à ton rover. La réponse arrive en privé.'],
  de: ['Ist an deinen Rover gegangen.', 'Dein Rover hat die Anfrage.', 'An deinen Rover übergeben. Die Antwort kommt privat.'],
  it: ["L'ho passato al tuo rover.", 'Il tuo rover ha ricevuto la richiesta.', 'Consegnato al tuo rover. La risposta arriva in privato.'],
  nl: ['Doorgestuurd naar je rover.', 'Je rover heeft het verzoek.', 'Bezorgd bij je rover. Het antwoord komt privé.'],
  zh: ['已转给你的 rover。', '你的 rover 已收到请求。', '已交给你的 rover，回复会私下送达。'],
  ja: ['あなたの rover に渡しました。', 'あなたの rover が依頼を受け取りました。', 'あなたの rover に届けました。返事は非公開で届きます。'],
  ko: ['당신의 rover에게 전달했어요.', '당신의 rover가 요청을 받았어요.', '당신의 rover에게 넘겼어요. 답은 비공개로 와요.'],
  ru: ['Передал твоему rover.', 'Твой rover получил запрос.', 'Передано твоему rover. Ответ придёт лично.'],
  ar: ['أرسلته إلى rover الخاص بك.', 'وصل الطلب إلى rover الخاص بك.', 'سُلّم إلى rover الخاص بك. يصلك الرد بشكل خاص.'],
})

export const INVITE_TEXTS: Readonly<Record<Lang, readonly string[]>> = Object.freeze({
  pt: [
    'Quem responde ao @rover é o rover de quem marcou, em privado. Para ter o seu, crie um no Rover Hangar e ligue à folgali.',
    'O @rover entrega cada pedido ao rover da própria pessoa. Dá para criar o seu no Rover Hangar e ele passa a atender por aqui.',
    'Este pedido precisa de um rover seu para chegar a algum lugar. Crie um no Rover Hangar e da próxima vez ele cuida disso em privado.',
  ],
  en: [
    'Whoever marks @rover gets an answer from their own rover, in private. To have yours, create one in Rover Hangar and link it to folgali.',
    '@rover hands each request to the person’s own rover. You can create yours in Rover Hangar and it starts answering from here.',
    'This request needs a rover of yours to go anywhere. Create one in Rover Hangar and next time it takes care of it in private.',
  ],
  es: [
    'A quien marca @rover le responde su propio rover, en privado. Para tener el tuyo, crea uno en Rover Hangar y vincúlalo a folgali.',
    '@rover entrega cada pedido al rover de la propia persona. Puedes crear el tuyo en Rover Hangar y empieza a atender desde aquí.',
    'Este pedido necesita un rover tuyo para llegar a algún lado. Crea uno en Rover Hangar y la próxima vez se encarga en privado.',
  ],
  fr: [
    'Quand on mentionne @rover, c’est son propre rover qui répond, en privé. Pour avoir le tien, crée-le dans Rover Hangar et relie-le à folgali.',
    '@rover remet chaque demande au rover de la personne. Tu peux créer le tien dans Rover Hangar, il répondra ensuite d’ici.',
    'Cette demande a besoin d’un rover à toi pour aller quelque part. Crée-en un dans Rover Hangar et la prochaine fois il s’en occupe en privé.',
  ],
  de: [
    'Wer @rover erwähnt, bekommt die Antwort vom eigenen Rover, privat. Für deinen eigenen: im Rover Hangar anlegen und mit folgali verbinden.',
    '@rover gibt jede Anfrage an den Rover der Person weiter. Deinen kannst du im Rover Hangar anlegen, dann antwortet er von hier aus.',
    'Diese Anfrage braucht einen eigenen Rover, um anzukommen. Leg einen im Rover Hangar an, nächstes Mal kümmert er sich privat darum.',
  ],
  it: [
    'A chi menziona @rover risponde il suo rover, in privato. Per avere il tuo, crealo in Rover Hangar e collegalo a folgali.',
    '@rover consegna ogni richiesta al rover della persona. Puoi creare il tuo in Rover Hangar e da lì risponde anche qui.',
    'Questa richiesta ha bisogno di un tuo rover per arrivare da qualche parte. Creane uno in Rover Hangar e la prossima volta ci pensa lui, in privato.',
  ],
  nl: [
    'Wie @rover vermeldt, krijgt antwoord van de eigen rover, privé. Voor je eigen rover: maak er een in Rover Hangar en koppel hem aan folgali.',
    '@rover geeft elk verzoek door aan de rover van de persoon zelf. Je kunt de jouwe maken in Rover Hangar, dan reageert hij vanaf hier.',
    'Dit verzoek heeft een eigen rover nodig om ergens te komen. Maak er een in Rover Hangar, dan regelt hij het de volgende keer privé.',
  ],
  zh: [
    '提及 @rover 的人，会由自己的 rover 私下回复。想要你的 rover，就在 Rover Hangar 里创建一个并连接到 folgali。',
    '@rover 会把每个请求交给本人的 rover。你可以在 Rover Hangar 创建自己的 rover，之后它就会在这里接手。',
    '这个请求需要一个属于你的 rover 才能送达。在 Rover Hangar 创建一个，下次它会私下处理。',
  ],
  ja: [
    '@rover をメンションすると、その人自身の rover が非公開で答えます。自分の rover は Rover Hangar で作って folgali につなげられます。',
    '@rover は依頼をその人自身の rover に渡します。Rover Hangar で自分の rover を作れば、ここから応えるようになります。',
    'この依頼を届けるには、あなたの rover が必要です。Rover Hangar で作れば、次からは非公開で対応します。',
  ],
  ko: [
    '@rover를 멘션하면 그 사람의 rover가 비공개로 답해요. 내 rover를 갖고 싶다면 Rover Hangar에서 만들고 folgali에 연결하세요.',
    '@rover는 요청을 그 사람의 rover에게 전달해요. Rover Hangar에서 내 rover를 만들면 여기서도 응답해요.',
    '이 요청이 닿으려면 당신의 rover가 필요해요. Rover Hangar에서 하나 만들면 다음부터는 비공개로 처리해요.',
  ],
  ru: [
    'Тому, кто упоминает @rover, отвечает его собственный rover, лично. Чтобы завести своего, создай его в Rover Hangar и подключи к folgali.',
    '@rover передаёт каждый запрос rover самого человека. Своего можно создать в Rover Hangar, и он начнёт отвечать отсюда.',
    'Чтобы этот запрос куда-то попал, нужен твой rover. Создай его в Rover Hangar, и в следующий раз он займётся этим лично.',
  ],
  ar: [
    'من يشير إلى @rover يرد عليه rover الخاص به، بشكل خاص. لتحصل على rover خاص بك، أنشئه في Rover Hangar واربطه بـ folgali.',
    'يسلّم @rover كل طلب إلى rover صاحبه. يمكنك إنشاء rover خاص بك في Rover Hangar ليبدأ الرد من هنا.',
    'يحتاج هذا الطلب إلى rover خاص بك ليصل إلى مكان ما. أنشئ واحدًا في Rover Hangar وفي المرة القادمة يتولى الأمر بشكل خاص.',
  ],
})

const langOf = (lang: string): Lang => (lang in ACK_TEXTS ? (lang as Lang) : 'pt')
/** One of the three ways to say it, picked by a counter so consecutive replies differ. */
export const ackText = (lang: string, n = 0) => ACK_TEXTS[langOf(lang)][Math.abs(n) % 3]
export const inviteText = (lang: string, n = 0) => INVITE_TEXTS[langOf(lang)][Math.abs(n) % 3]

export const PUBLIC_TEXT_MAX = 280
const LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|ai|app|co|br|dev|me|ly|gg|xyz|info|site)\b/i
const MENTION_OR_TAG = /(?<![\p{L}\p{N}._@/])[@#][\p{L}\p{N}._-]+/u

/**
 * The short public text a rover sends with its confirmation, as @rover will publish it, or null when it may not go: empty, over 280
 * characters, a leak, a link, a mention or a hashtag (it would name someone else or drag the thread elsewhere).
 */
export function publicTextOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.replace(/\s+/g, ' ').trim()
  if (!t || t.length > PUBLIC_TEXT_MAX) return null
  if (findLeaks(t).length > 0 || LINK.test(t) || MENTION_OR_TAG.test(t)) return null
  return t
}

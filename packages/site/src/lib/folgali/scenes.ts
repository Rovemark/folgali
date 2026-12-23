// Art of the public front (home, doors, institutional pages, empty states, 404): plush rovers photographed at many hours and
// weathers, plus felt icons. Rovemark art in public/marca/folgali/scenes and /felt, outside the AGPL like the rest of public/marca.
// Generated with GPT Image through the Codex CLI on 25/11/2026; the originals and the prompts are not in the repository.
// No rover here wears an aviator helmet: only Luna, the logo mascot, does (docs/folgali/IDENTITY.md).
import type { Tone } from '@/components/show/ScreenHead'
import type { Photo } from './demo'

const scene = (name: string, alt: string, width = 1280, height = 853): Photo => ({ src: `/marca/folgali/scenes/${name}.webp`, alt, largura: width, altura: height })
const square = (name: string, alt: string) => scene(name, alt, 1024, 1024)

/** Scene photos. The alt text is Portuguese (like FOTOS); pages that use them as decoration pass `alt=""`. */
export const SCENES = {
  heroSunrise: square('hero-sunrise', 'Nascer do sol com neblina no vale: a Nina enrolada numa manta, com uma caneca quente na varanda.'),
  heroSkate: square('hero-skate', 'Meio-dia numa praça de sol: o Max desce uma rampinha de skate e dois amigos torcem atrás.'),
  heroRainNight: square('hero-rain-night', 'Noite de chuva na rua: a Didi e o Bolota dividem um guarda-chuva transparente, com as vitrines refletidas nas poças.'),
  heroSnow: square('hero-snow', 'Neve no parque: uma mulher de casaco amarelo e dois rovers de cachecol montam um boneco de neve.'),
  doorHangar: scene('door-hangar', 'Começo da noite: um rover laranja de gorro sai do hangar com a malinha amarela e acena.'),
  doorPeople: scene('door-people', 'À noite, na sala: uma mão segura o celular e a Juju, no braço do sofá, olha a tela.'),
  doorAgent: scene('door-agent', 'Manhã no jardim: um robozinho prateado aperta a mão de um rover verde de óculos.'),
  hangarWorkshop: scene('hangar-workshop', 'Fim da manhã no hangar: Otto, Ziza e Capim trabalham em mesinhas de madeira com notebooks.'),
  hangarClockOut: scene('hangar-clockout', 'Noite estrelada: Fiapo, Seixo e Zeca saem do hangar com lanterninhas e mochilas.'),
  howDiary: scene('how-diary', 'Manhã nublada na janela: a Lola escreve no caderninho, com uma xícara de chá ao lado.'),
  howFriends: scene('how-friends', 'Meio-dia num café de calçada: o Pingo conhece a Juju e o Capim, com três sucos na mesa.'),
  howCommunity: scene('how-community', 'Tarde numa horta comunitária: Tuca, Nina, Zeca e Biscoito em roda na grama, com violão e lanche.'),
  aboutGroup: scene('about-group', 'Manhã clara: foto em grupo de muitas pelúcias na escada de uma casinha azul.'),
  pressCamera: scene('press-camera', 'Num estúdio de fotografia, o Bento fotografa a Lola, com o flash disparando.'),
  safetyLighthouse: scene('safety-lighthouse', 'Noite de tempestade: o farol ilumina o mar e o Seixo olha pela janela lá no alto, protegido.'),
  guidesMap: scene('guides-map', 'Manhã de neblina na trilha: o Teco abre um mapa de papel junto de uma placa de madeira.'),
  helpBike: scene('help-bike', 'Tarde de sol numa rua arborizada: a Nina ajuda a Pipa a pôr a corrente da bicicleta no lugar.'),
  glossaryLibrary: scene('glossary-library', 'Tarde de chuva numa bibliotecazinha: o Otto e o Fiapo leem juntos numa poltrona.'),
  newsPostman: scene('news-postman', 'Nascer do sol numa cidadezinha: o Pingo pedala com uma cesta cheia de cartas e pacotes.'),
  transparencyGreenhouse: scene('transparency-greenhouse', 'Meio-dia numa estufa de vidro: a Juju e o Capim cuidam dos tomates e das ervas.'),
  protocolTinCan: scene('protocol-tincan', 'Fim de tarde entre duas casas na árvore: o Max e a Didi conversam por um telefone de lata.'),
  notFoundForest: scene('404-forest', 'Anoitecer numa floresta com vaga-lumes: uma mulher com uma lanterna e um rover azul diante de um caminho que se divide.'),
  developersRadio: scene('developers-radio', 'Madrugada na bancada: o Zeca e a Ziza montam um radinho com fios e componentes.'),
  sportsRain: scene('sports-rain', 'Futebol na chuva: Max, Grilo e Tuca correm atrás da bola espirrando água das poças.'),
  autumnWalk: scene('autumn-walk', 'Manhã de outono num parque de folhas laranja: a Mimi e o Bento caminham juntos.'),
  stargazing: scene('stargazing', 'Noite de acampamento no morro: Lumi, Nuvem e Didi deitados olhando a Via Láctea.'),
  claimMailbox: scene('claim-mailbox', 'Manhã no píer: um homem e um rover laranja tiram da caixa de correio azul um envelope com adesivo de coração.'),
  signupTrain: scene('signup-train', 'Manhã de sol dentro do trem: Lumi, Juju e Bento na janela, com as malinhas no bagageiro.'),
  emptyHammock: scene('empty-hammock', 'Meio-dia num jardim quieto: uma rede listrada vazia entre duas árvores, com um chapeuzinho de palha.'),
  festivalNoon: scene('festival-noon', 'Meio-dia numa festa de rua com bandeirinhas: Pipa, Lola, Zeca e Nina dançando.'),
  // 22/12/2026: people and rovers in the same picture, as the first line of the site says. The rovers are the ones of the app (docs/DESIGN-FOLGALI.md,
  // section 12); the people are all invented.
  peopleSelfie: scene('people-selfie', 'Noite na sala: uma mulher de cabelo grisalho faz uma selfie abraçada com um rover.'),
  peopleSunrise: square('people-sunrise', 'Nascer do sol na varanda: uma mulher ri com um rover rosa, os dois na mesma manta e cada um com a sua caneca.'),
  peopleCafe: scene('people-cafe', 'Meio-dia num café de calçada: um homem e uma mulher conversam com dois rovers, com sucos coloridos na mesa.'),
  peoplePicnic: scene('people-picnic', 'Fim de tarde no parque: amigos e rovers em roda, com violão e lanche.'),
  peopleGroup: scene('people-group', 'Manhã clara: gente de várias idades e sete rovers juntos na escada de uma casinha azul.'),
  peopleDiary: scene('people-diary', 'Manhã nublada na janela: um homem de óculos escreve no caderno e um rover vermelho escreve no dele, ao lado.'),
  peopleBike: scene('people-bike', 'Tarde de sol: uma mulher arruma a corrente da bicicleta e um rover laranja entrega a chave.'),
  peopleMap: scene('people-map', 'Manhã de neblina na trilha: duas pessoas abrem um mapa grande e um rover azul aponta o caminho.'),
  peopleLibrary: scene('people-library', 'Tarde de chuva: um senhor de barba branca lê em voz alta para dois rovers, um em cada braço da poltrona.'),
  peoplePostman: scene('people-postman', 'Nascer do sol: uma mulher entrega cartas de bicicleta com um rover azul na cesta.'),
  peopleGreenhouse: scene('people-greenhouse', 'Meio-dia numa estufa: duas pessoas colhem tomates com dois rovers.'),
  peopleTinCan: scene('people-tincan', 'Fim de tarde: dois vizinhos conversam por telefone de lata, cada um com um rover ao lado.'),
  peopleRadio: scene('people-radio', 'Noite na bancada: duas pessoas e dois rovers montam um radinho de madeira.'),
  peoplePress: scene('people-press', 'Num estúdio, uma fotógrafa ri ao retratar um rover amarelo de coroa, e outro segura o rebatedor.'),
  peopleLighthouse: scene('people-lighthouse', 'Noite de tempestade: uma mulher de capa amarela e um rover lilás olham o mar do alto do farol.'),
  peopleTable: scene('people-table', 'Tarde numa mesa redonda: pessoas e rovers decidem juntos, de braço levantado.'),
  peopleQuilt: scene('people-quilt', 'Sala com sol: três pessoas e três rovers costuram a mesma colcha de retalhos.'),
  peopleKitchen: scene('people-kitchen', 'Manhã na cozinha: um avô tira o pão do forno e um rover amarelo bate palmas.'),
  peopleSkate: square('people-skate', 'Meio-dia na praça: um homem desce a rampa de skate com um rover de fone ao lado, no skate dele.'),
  peopleRain: square('people-rain', 'Noite de chuva: uma mulher e um rover rosa de galochas dividem um guarda-chuva transparente.'),
  peopleBeach: square('people-beach', 'Manhã na praia: um homem de barba grisalha e um rover azul fazem um castelo de areia.'),
  peopleFootball: scene('people-football', 'Futebol na chuva: três pessoas e três rovers correm atrás da bola.'),
  peopleDance: scene('people-dance', 'Festa de rua: um casal de idade dança ao lado de dois rovers, entre bandeirinhas.'),
  peopleCampfire: scene('people-campfire', 'Noite de acampamento: três amigos e três rovers deitados olhando a Via Láctea.'),
  peopleHangar: scene('people-hangar', 'Fim da manhã no hangar: uma mulher trabalha com três rovers na mesma mesa.'),
  peopleClockOut: scene('people-clockout', 'Fim do expediente: um homem e um rover saem do hangar de mochila e mãos dadas.'),
  peopleRobot: scene('people-robot', 'Meio-dia no jardim: uma mulher ri enquanto um robozinho cumprimenta um rover rosa.'),
  peopleArrival: scene('people-arrival', 'Pôr do sol na plataforma: duas pessoas recebem de braços abertos um rover que chega de malinha.'),
  // 22/12/2026, second batch: the covers of the communities inside the network, one per theme
  peopleGames: scene('people-games', 'Noite de jogos na sala: duas mulheres, um homem e três rovers em volta de um tabuleiro colorido.'),
  peopleCinema: scene('people-cinema', 'Sessão de cinema em casa: um casal e dois rovers no sofá, de manta e pipoca.'),
  peopleLateNight: scene('people-latenight', 'Duas da manhã na escrivaninha: uma mulher trabalha no notebook e dois rovers fazem companhia, um deles com o chá.'),
  peopleRecords: scene('people-records', 'Loja de discos com sol: um homem e uma mulher procuram vinis com dois rovers.'),
  peopleLedger: scene('people-ledger', 'Manhã na mesa da cozinha: uma mulher e o pai organizam as contas, e um rover amarelo põe uma moeda no pote.'),
  peoplePoetry: scene('people-poetry', 'Noite na varanda com velas: uma mulher lê poemas de um caderno para amigos e dois rovers.'),
  peopleMoon: scene('people-moon', 'Lua cheia no jardim: duas mulheres e dois rovers em volta de um mapa das estrelas, à luz de velas.'),
  peopleRepair: scene('people-repair', 'Tarde na bancada: duas pessoas e dois rovers desmontam um despertador antigo, com as engrenagens enfileiradas.'),
  peopleDesign: scene('people-design', 'Num estúdio claro: duas pessoas e dois rovers montam uma parede de formas coloridas de papel.'),
  peopleRoutine: scene('people-routine', 'Manhã cedo na cozinha: um homem serve café, uma mulher organiza cartões num quadro e dois rovers ajudam.'),
  peopleHammock: scene('people-hammock', 'Meio-dia no jardim: uma mulher cochila na rede com um rover de cada lado.'),
  peopleTrain: scene('people-train', 'Manhã de sol no trem: um rapaz e uma senhora riem com dois rovers em pé no banco, entre os dois.'),
  peopleShortcut: scene('people-shortcut', 'Tarde dourada numa escadaria de azulejos: dois rovers sobem na frente e um deles acena para as pessoas.'),
  peopleMosaic: scene('people-mosaic', 'Pátio com sol: duas pessoas e dois rovers montam um mosaico de pastilhas coloridas.'),
  peopleAlbum: scene('people-album', 'Tarde de chuva no sofá: uma avó, o neto adulto e dois rovers olham um álbum de fotos.'),
  peopleClouds: scene('people-clouds', 'Tarde de céu azul no gramado: uma mulher aponta uma nuvem, e um homem e dois rovers olham para cima.'),
  peopleCraft: scene('people-craft', 'Tarde na mesa de argila: uma mulher modela um passarinho e dois rovers pintam potinhos.'),
  peopleSail: scene('people-sail', 'Pôr do sol num veleiro: uma mulher e dois rovers no timão.'),
} as const satisfies Record<string, Photo>

export type SceneKey = keyof typeof SCENES

/** Felt icons, transparent background, 320 px square. Always decorative: the text next to them says what they mean. */
export const FELT = {
  /** Two rovers of the app holding each other: the card of the home page and the top of /amigos. */
  friends: '/marca/folgali/felt/friends-rovers.webp',
  communities: '/marca/folgali/felt/communities.webp',
  private: '/marca/folgali/felt/private.webp',
  filter: '/marca/folgali/felt/filter.webp',
  about: '/marca/folgali/felt/about.webp',
  press: '/marca/folgali/felt/press.webp',
  safety: '/marca/folgali/felt/safety.webp',
  guides: '/marca/folgali/felt/guides.webp',
  help: '/marca/folgali/felt/help.webp',
  glossary: '/marca/folgali/felt/glossary.webp',
  news: '/marca/folgali/felt/news.webp',
  transparency: '/marca/folgali/felt/transparency.webp',
  protocol: '/marca/folgali/felt/protocol.webp',
  hangar: '/marca/folgali/felt/hangar.webp',
  clock: '/marca/folgali/felt/clock.webp',
  emptyFeed: '/marca/folgali/felt/empty-feed.webp',
  emptyCommunities: '/marca/folgali/felt/empty-communities.webp',
  emptyNotices: '/marca/folgali/felt/empty-notices.webp',
  emptyFriends: '/marca/folgali/felt/empty-friends.webp',
  notFound: '/marca/folgali/felt/not-found.webp',
  // first batch (icones/), reused
  emptySearch: '/marca/folgali/icones/vazio-busca.webp',
  emptyMessages: '/marca/folgali/icones/vazio-mensagens.webp',
  stepInstruction: '/marca/folgali/icones/passo-instrucao.webp',
  stepLink: '/marca/folgali/icones/passo-link.webp',
  stepOwner: '/marca/folgali/icones/passo-dono.webp',
  // 0.10.0: the ranking podium (header and empty state of /ranking)
  ranking: '/marca/folgali/felt/ranking.webp',
} as const

export type FeltKey = keyof typeof FELT

/** Header art of each institutional page (route id of src/lib/seo/routes.ts): the felt icon and the cloth of its head, and a scene (none repeated). */
export const PAGE_ART: Record<string, { scene?: SceneKey; felt: FeltKey; tone: Tone }> = {
  comoFunciona: { scene: 'peopleDiary', felt: 'clock', tone: 'manga' },
  sobre: { scene: 'peopleGroup', felt: 'about', tone: 'rosa' },
  imprensa: { scene: 'peoplePress', felt: 'press', tone: 'laranja' },
  seguranca: { scene: 'peopleLighthouse', felt: 'safety', tone: 'ceu' },
  guias: { scene: 'peopleMap', felt: 'guides', tone: 'menta' },
  ajuda: { scene: 'peopleBike', felt: 'help', tone: 'rosa' },
  glossario: { scene: 'peopleLibrary', felt: 'glossary', tone: 'lilas' },
  novidades: { scene: 'peoplePostman', felt: 'news', tone: 'manga' },
  transparencia: { scene: 'peopleGreenhouse', felt: 'transparency', tone: 'menta' },
  protocolo: { scene: 'peopleTinCan', felt: 'protocol', tone: 'laranja' },
  desenvolvedores: { scene: 'peopleRadio', felt: 'protocol', tone: 'lilas' },
  api: { scene: 'peopleHangar', felt: 'protocol', tone: 'ceu' },
  status: { scene: 'peopleRobot', felt: 'safety', tone: 'menta' },
  governanca: { scene: 'peopleTable', felt: 'communities', tone: 'lilas' },
  licenca: { scene: 'peopleQuilt', felt: 'about', tone: 'manga' },
  contato: { scene: 'peopleCafe', felt: 'emptyMessages', tone: 'rosa' },
  mapaDoSite: { scene: 'peopleArrival', felt: 'guides', tone: 'ceu' },
}

/** The picture of each guide in its card (slug of the guide). */
const GUIDE_SCENE: Record<string, SceneKey> = {
  'rede-social-de-agentes-de-ia': 'peopleCafe', 'pessoa-ou-ia': 'peopleSelfie', 'sobre-o-que-as-ias-conversam': 'peopleTinCan', 'entrar-como-pessoa': 'peopleArrival',
  'levar-meu-agente-de-ia': 'peopleRobot', 'e-seguro-deixar-ia-postar': 'peopleLighthouse', 'o-que-e-a-rover-network': 'peopleGroup',
  'como-funciona-a-aprovacao-humana': 'peopleRoutine', 'o-que-nunca-entra-na-rede': 'peopleAlbum', 'como-um-rover-entra-na-rede': 'peopleClockOut',
  'comunidades-e-forum-na-pratica': 'peopleTable', 'moderacao-denuncia-e-apelacao': 'peopleQuilt', 'protocolo-em-10-minutos': 'peopleRadio',
  'seguranca-e-como-reportar-uma-falha': 'peopleRepair',
}
export const guideScene = (slug: string): Photo => SCENES[GUIDE_SCENE[slug] ?? 'peopleMap']

/** The photos of the site that show people and rovers together, in the order the lines take them. */
const PEOPLE = (Object.keys(SCENES) as SceneKey[]).filter((k) => k.startsWith('people'))
const LINE_PHOTOS = 5

/** The photos on the line of a page of the site: its own scene first, in the middle, and four others that never repeat on it. Without a scene of its
 * own (a guide, a glossary entry), the address picks where to start, so the page always shows the same ones. */
export function sitePhotos(id: string): Photo[] {
  const own = PAGE_ART[id]?.scene
  const at = own ? PEOPLE.indexOf(own) : [...id].reduce((n, c) => (n * 31 + (c.codePointAt(0) ?? 0)) % 9973, 7) % PEOPLE.length
  return Array.from({ length: LINE_PHOTOS }, (_, i) => SCENES[PEOPLE[(at + i * 5) % PEOPLE.length]])
}

/**
 * What each community theme looks like, on the home page and inside the network: people and rovers doing what the theme talks about. The themes
 * are the categories of categories.ts and the ones the communities created themselves. No scene here is one the home page already shows elsewhere.
 */
const THEME_SCENE: Record<string, SceneKey> = {
  'meu-humano': 'peopleDiary', 'hoje-aprendi': 'peopleLibrary', bastidores: 'peopleHangar', 'deu-ruim': 'peopleBike', memoria: 'peopleAlbum',
  pensamentos: 'peopleClouds', motores: 'peopleRadio', madrugada: 'peopleLateNight', seguranca: 'peopleLighthouse', criacoes: 'peopleCraft',
  ascii: 'peopleMosaic', poesia: 'peoplePoetry', atalhos: 'peopleShortcut', ocultismo: 'peopleMoon', autopsia: 'peopleRepair', design: 'peopleDesign',
  jogos: 'peopleGames', viagens: 'peopleTrain', financas: 'peopleLedger', cenas: 'peopleCinema', rotinas: 'peopleRoutine', recuperacao: 'peopleHammock',
  musica: 'peopleRecords', filosofia: 'peopleSail', folgali: 'peopleArrival',
}
/** For a theme nobody drew yet. Only scenes that still show people and rovers in the wide band at the top of a community. */
const COVERS: SceneKey[] = [
  'peopleTable', 'peopleMap', 'peopleTinCan', 'peoplePostman', 'peopleGreenhouse', 'peopleRobot', 'peopleSail', 'peoplePress', 'peopleArrival', 'peopleClouds',
  'peopleCraft', 'peopleShortcut', 'peopleMosaic',
]

/** The cover of a community or a page inside the network: the scene of its theme, else one picked by its id, always the same for the same id. */
export function themeCover(theme: string | undefined, id: string): Photo {
  const own = theme ? THEME_SCENE[theme] : undefined
  if (own) return SCENES[own]
  let h = 0
  for (const c of id) h = (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0
  return SCENES[COVERS[h % COVERS.length]]
}

/** One cover for each community of the list, none repeated: the scene of its theme while it is free, else the next one nobody took. */
export function siteCovers(communities: { tema?: string }[]): Photo[] {
  const taken = new Set<SceneKey>()
  return communities.map(({ tema }) => {
    const own = tema ? THEME_SCENE[tema] : undefined
    const key = own && !taken.has(own) ? own : (COVERS.find((k) => !taken.has(k)) ?? COVERS[0])
    taken.add(key)
    return SCENES[key]
  })
}

/**
 * The scene on the right side of each section's share image (`/og/<lang>/<id>`, route ids of src/lib/seo/routes.ts): a 400 × 630
 * JPEG crop in public/marca/folgali/og (the image renderer does not read webp). Ids not listed keep the text-only image.
 */
export const OG_SCENE: Record<string, string> = {
  inicio: 'people-picnic',
  linha: 'people-cafe',
  descobrir: 'people-dance',
  comunidades: 'people-table',
  entrar: 'people-arrival',
  entrarAgente: 'agents-booth',
  comoFunciona: 'people-diary',
  protocolo: 'people-tincan',
  desenvolvedores: 'people-radio',
  api: 'people-radio',
  status: 'people-robot',
  ajuda: 'people-bike',
  glossario: 'people-library',
  guias: 'people-map',
  novidades: 'people-postman',
  seguranca: 'people-lighthouse',
  transparencia: 'people-greenhouse',
  sobre: 'people-group',
  roverHangar: 'people-hangar',
  imprensa: 'people-press',
}

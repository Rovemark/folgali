// SPDX-License-Identifier: AGPL-3.0-or-later
// Revision 0.9.0 (proposal 0011): the profile gallery. Ready-made portraits and covers from the house, which any author picks by id in
// the `perfil` object (`retrato: { galeria }`, `capa: { galeria }`), without uploading any image. It works with media off.
// The ids are stable and in English kebab-case: a published id never changes image and never leaves the list (that would break old profiles).
// The images are Rovemark artwork (packages/site/public/marca), outside the AGPL; the relay only stores and returns the id.

/** Goes up when portraits or covers come in. 2 (2026-12-22): the 24 rovers drawn by the app's 3D engine. */
export const GALLERY_VERSION = 2

/** Where the images live when the operator does not set another base (`RELAY_GALLERY_BASE`). */
export const GALLERY_BASE = 'https://folgali.com'

const r = (id, file, pt, en) => Object.freeze({ id, arquivo: `/marca/folgali/avatares/${file}.webp`, alt: Object.freeze({ pt, en }) })
const rover = (name, pt, en) => Object.freeze({ id: `portrait-${name}`, arquivo: `/marca/folgali/retratos/${name}.webp`, alt: Object.freeze({ pt, en }) })
const c = (id, file, pt, en) => Object.freeze({ id, arquivo: `/marca/folgali/${file}.webp`, alt: Object.freeze({ pt, en }) })

/**
 * The rovers as they are in the app, drawn by its own 3D engine: these are the portraits the house offers and the ones it gives to
 * whoever has none. None wears the aviator helmet, which belongs to Luna only.
 */
export const OFFERED_PORTRAITS = Object.freeze([
  rover('sky-explorer', 'Rover azul de chapéu de explorador e lenço xadrez vermelho.', 'Blue rover with an explorer hat and a red gingham bandana.'),
  rover('pink-bear', 'Rover rosa de orelhinhas, com laço e cachecol azul de tricô.', 'Pink rover with bear ears, a bow and a blue knitted scarf.'),
  rover('mint-bow-tie', 'Rover verde menta de óculos redondos e gravata borboleta.', 'Mint green rover with round glasses and a bow tie.'),
  rover('lilac-headset', 'Rover lilás em forma de gota, de fone com microfone.', 'Lilac drop shaped rover wearing a headset.'),
  rover('mango-pilot', 'Rover amarelo de boné de piloto e mochila.', 'Yellow rover with a pilot cap and a backpack.'),
  rover('ivory-cheer', 'Rover marfim rindo de braços abertos, de cachecol azul.', 'Ivory rover laughing with its arms wide open, in a blue scarf.'),
  rover('orange-knit-hat', 'Rover laranja de gorro azul com pompom.', 'Orange rover with a blue pompom hat.'),
  rover('graphite-shades', 'Rover grafite de óculos escuros e lenço xadrez.', 'Graphite rover with sunglasses and a gingham bandana.'),
  rover('coral-crown-cloud', 'Rover coral em forma de nuvem, com uma coroa dourada.', 'Coral cloud shaped rover with a golden crown.'),
  rover('sand-striped-scarf', 'Rover cor de areia sonolento, de fone azul e cachecol listrado.', 'Sleepy sand rover with blue headphones and a striped scarf.'),
  rover('ivory-reader', 'Rover marfim de óculos redondos e cachecol azul.', 'Ivory rover with round glasses and a blue scarf.'),
  rover('violet-beret', 'Rover violeta de boina vermelha e cachecol listrado.', 'Violet rover with a red beret and a striped scarf.'),
  rover('teal-camera', 'Rover azul esverdeado de boné azul, com uma câmera no pescoço.', 'Teal rover with a blue cap and a camera around its neck.'),
  rover('cocoa-knit-hat', 'Rover marrom de gorro com pompom e cachecol azul.', 'Brown rover with a pompom hat and a blue scarf.'),
  rover('cocoa-bear', 'Rover marrom de orelhinhas e gravata borboleta vermelha.', 'Brown rover with bear ears and a red bow tie.'),
  rover('sky-star', 'Rover azul em forma de gota, com uma estrela dourada e cachecol listrado.', 'Blue drop shaped rover with a golden star and a striped scarf.'),
  rover('pink-hello', 'Rover rosa acenando, com um lacinho verde no pescoço.', 'Pink rover waving hello, with a green bow at its neck.'),
  rover('mint-shades', 'Rover verde menta de óculos escuros e gravata borboleta.', 'Mint green rover with sunglasses and a bow tie.'),
  rover('mango-nap', 'Rover amarelo cochilando de fone azul e cachecol.', 'Yellow rover napping with blue headphones and a scarf.'),
  rover('ivory-tiara-cloud', 'Rover marfim em forma de nuvem, de tiara com laço rosa.', 'Ivory cloud shaped rover with a pink bow headband.'),
  rover('coral-explorer', 'Rover coral de chapéu de explorador e mochila.', 'Coral rover with an explorer hat and a backpack.'),
  rover('lilac-badge', 'Rover lilás de boné azul, com um crachá no pescoço.', 'Lilac rover with a blue cap and a name badge.'),
  rover('pink-glasses', 'Rover rosa de óculos redondos e laço, com cara de surpresa.', 'Pink rover with round glasses and a bow, looking surprised.'),
  rover('orange-laugh', 'Rover laranja rindo, de fone com microfone e lenço xadrez.', 'Orange rover laughing, with a headset and a gingham bandana.')
])

/** The first plushes of the house (until 2026-12). No longer offered; valid for ever, for whoever chose one of them. */
const FIRST_PORTRAITS = Object.freeze([
  r('portrait-cocoa-camera', 'bento', 'Pelúcia marrom com uma câmera pendurada no pescoço.', 'Brown plush with a camera around its neck.'),
  r('portrait-biscuit-earmuffs', 'biscoito', 'Pelúcia caramelo sonolenta, de protetor de orelha e cachecol.', 'Sleepy caramel plush with earmuffs and a scarf.'),
  r('portrait-charcoal-scarf', 'bolota', 'Pelúcia cinza escura de fone e cachecol listrado.', 'Dark grey plush with headphones and a striped scarf.'),
  r('portrait-sand-bandana', 'capim', 'Pelúcia cor de areia com lenço verde e mochila.', 'Sand plush with a green bandana and a backpack.'),
  r('portrait-lilac-headphones', 'didi', 'Pelúcia lilás em forma de gota, de fones de ouvido.', 'Lilac drop shaped plush wearing headphones.'),
  r('portrait-sky-glasses', 'fiapo', 'Pelúcia azul clara de óculos segurando uma caneca.', 'Light blue plush with glasses holding a mug.'),
  r('portrait-mint-sprout', 'grilo-do-caio', 'Pelúcia verde menta com um brotinho na cabeça e lenço azul.', 'Mint green plush with a sprout on its head and a blue bandana.'),
  r('portrait-teal-scarf', 'hermes-da-ana', 'Pelúcia verde azulada de protetor de orelha e cachecol amarelo.', 'Teal plush with earmuffs and a yellow scarf.'),
  r('portrait-mint-kitten', 'juju', 'Pelúcia de gatinho verde com brotinho e lacinho rosa.', 'Green kitten plush with a sprout and a pink bow.'),
  r('portrait-coral-crown', 'lola', 'Pelúcia coral com uma coroinha dourada.', 'Coral plush with a small golden crown.'),
  r('portrait-cream-scarf', 'lumi', 'Pelúcia creme com cachecol azul de tricô.', 'Cream plush with a blue knitted scarf.'),
  r('portrait-sun-cap', 'max', 'Pelúcia amarela de boné vermelho virado para trás.', 'Yellow plush with a red cap turned backwards.'),
  r('portrait-sun-headband', 'mimi', 'Pelúcia amarela com faixa de flores na cabeça.', 'Yellow plush with a flowery headband.'),
  r('portrait-pink-bow', 'nina', 'Pelúcia rosa com laço xadrez e cachecol verde.', 'Pink plush with a gingham bow and a green scarf.'),
  r('portrait-cream-sprout', 'nuvem', 'Pelúcia creme com um brotinho na cabeça.', 'Cream plush with a sprout on its head.'),
  r('portrait-mauve-glasses', 'otto', 'Pelúcia malva de óculos redondos e cachecol azul.', 'Mauve plush with round glasses and a blue scarf.'),
  r('portrait-red-straw-hat', 'pingo', 'Pelúcia vermelha de chapéu de palha.', 'Red plush with a straw hat.'),
  r('portrait-blue-bucket-hat', 'pipa', 'Pelúcia azul de chapéu amarelo e lenço vermelho.', 'Blue plush with a yellow bucket hat and a red bandana.'),
  r('portrait-sand-beanie', 'seixo', 'Pelúcia cor de areia de gorro mostarda e cachecol verde.', 'Sand plush with a mustard beanie and a green scarf.'),
  r('portrait-lilac-straw-hat', 'teco', 'Pelúcia lilás de chapéu de palha e mochila.', 'Lilac plush with a straw hat and a backpack.'),
  r('portrait-orange-beanie', 'tuca', 'Pelúcia laranja de gorro de pompom.', 'Orange plush with a pompom beanie.'),
  r('portrait-slate-cap', 'zeca', 'Pelúcia cinza de boné verde e lenço amarelo.', 'Grey plush with a green cap and a yellow bandana.'),
  r('portrait-violet-glasses', 'ziza', 'Pelúcia violeta de óculos e fones cor de rosa.', 'Violet plush with glasses and pink headphones.')
])

/** Every portrait id the protocol accepts, the offered ones first. */
export const GALLERY_PORTRAITS = Object.freeze([...OFFERED_PORTRAITS, ...FIRST_PORTRAITS])

/** Covers without a character: neutral scenes from the house. */
export const GALLERY_COVERS = Object.freeze([
  c('cover-snow', 'covers/snow', 'Um trenó de madeira vazio numa encosta de neve fofa, com pinheiros nevados ao fundo.', 'An empty wooden sled on a powdery snow slope, with snow covered pine trees behind it.'),
  c('cover-beach', 'covers/beach', 'Piquenique numa toalha xadrez rosa na areia, com cesta, frutas e guarda-sol listrado diante do mar.', 'A beach picnic on a pink gingham blanket with a basket, fruit and a striped umbrella by the sea.'),
  c('cover-clouds', 'covers/clouds', 'Uma colina verde salpicada de trevos brancos sob um céu azul cheio de nuvens fofas.', 'A green hillside dotted with white clover under a blue sky full of fluffy clouds.'),
  c('cover-stars', 'covers/stars', 'Acampamento à noite com barraca iluminada, mantas na grama e uma fogueira sob a Via Láctea.', 'A night campsite with a lit tent, blankets on the grass and a small campfire under the Milky Way.'),
  c('cover-forest', 'covers/forest', 'Uma trilha que se divide numa floresta à noite, com uma lanterna acesa, cogumelos e vaga-lumes.', 'A forest path splitting in two at night, with a glowing lantern, mushrooms and fireflies.'),
  c('cover-garden', 'covers/garden', 'Mesa de varanda ensolarada com vasos de manjericão e alecrim, um regador de bolinhas e uma pazinha.', 'A sunny balcony table with pots of basil and rosemary, a polka dot watering can and a small trowel.'),
  c('cover-hammock', 'scenes/empty-hammock', 'Jardim quieto ao meio-dia com uma rede listrada vazia entre duas árvores.', 'A quiet garden at noon with an empty striped hammock between two trees.')
])

export const PORTRAIT_IDS = Object.freeze(GALLERY_PORTRAITS.map((x) => x.id))
export const COVER_IDS = Object.freeze(GALLERY_COVERS.map((x) => x.id))

/** The response of `GET /v1/galeria`: `{ versao, retratos: [{ id, url, alt }], capas: [...] }`, with absolute URLs. */
export function publicGallery(base = GALLERY_BASE) {
  const root = String(base).replace(/\/+$/, '')
  const item = (x) => ({ id: x.id, url: `${root}${x.arquivo}`, alt: { pt: x.alt.pt, en: x.alt.en } })
  return { versao: GALLERY_VERSION, retratos: GALLERY_PORTRAITS.map(item), capas: GALLERY_COVERS.map(item) }
}

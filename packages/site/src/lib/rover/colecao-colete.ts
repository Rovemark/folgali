// Frente estática do Colete de Campo, adaptada do renderer do Hangar em acf51072.
// A pose de trabalho e o costado são renderizados apenas pelo Guarda-roupa.
import { H, type Measure } from './engine'

type RecorteVeste = readonly [u: number, v: number, largura: number, altura: number]

const COLETE = {
  cor: '#263a61', sombra: '#15223c', costura: '#c6aa83', debrum: '#dfc9a3',
  tecido: [.302, .412, .12, .133], frente: [.154, .36, .694, .50],
} as const

const CURVAS = {
  regular: { cintura: .459, cava: .10, volta: .11 },
  gota: { cintura: .477, cava: .13, volta: .16 },
} as const

const BARRA: Readonly<Record<string, number>> = {
  seixo: .74,
  bolinha: .76,
  gota: .79,
  feijao: .77,
  quadradinho: .76,
  oval: .77,
  pera: .77,
  marshmallow: .77,
  nuvem: .76,
  amendoim: .75,
  sino: .77,
  orelhinhas: .76,
}

function tecidoEm(m: Measure, densidade: number, y: number, base: number, x = 0, direita = m.W) {
  const caixa = { x: Math.max(0, Math.floor(x)), y: Math.max(0, Math.floor(y)), w: 0, h: 0 }
  caixa.w = Math.max(1, Math.min(m.W, Math.ceil(direita)) - caixa.x)
  caixa.h = Math.max(1, Math.min(H, Math.ceil(base)) - caixa.y)
  const tela = document.createElement('canvas')
  tela.width = Math.max(1, Math.ceil(caixa.w * densidade))
  tela.height = Math.max(1, Math.ceil(caixa.h * densidade))
  const c = tela.getContext('2d')!
  c.scale(tela.width / caixa.w, tela.height / caixa.h)
  c.translate(-caixa.x, -caixa.y)
  return { tela, caixa, c }
}

function limitarNaPelucia(c: CanvasRenderingContext2D, mascara: HTMLCanvasElement, m: Measure) {
  c.save()
  c.globalCompositeOperation = 'destination-in'
  c.drawImage(mascara, 0, 0, m.W, H)
  c.restore()
}

function parteDaArte(c: CanvasRenderingContext2D, img: HTMLImageElement, [u, v, du, dv]: RecorteVeste, x: number, y: number, w: number, h: number) {
  if (w <= 0 || h <= 0) return
  c.drawImage(img, img.naturalWidth * u, img.naturalHeight * v, img.naturalWidth * du, img.naturalHeight * dv, x, y, w, h)
}

// O escuro ocupa a borda interna da dobra. Não há sombra em torno do recorte inteiro.
function vivoDeCostura(c: CanvasRenderingContext2D, caminho: Path2D, largura: number, escuro: string, luz: string, pesponto?: string) {
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.strokeStyle = escuro
  c.lineWidth = largura * 1.95
  c.stroke(caminho)
  c.strokeStyle = luz
  c.lineWidth = largura
  c.stroke(caminho)
  if (pesponto) {
    c.strokeStyle = pesponto
    c.lineWidth = largura * .21
    c.setLineDash([largura * .83, largura * .81])
    c.stroke(caminho)
  }
  c.restore()
}

const amostras = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>()
function amostraDeTecido(c: CanvasRenderingContext2D, img: HTMLImageElement, recorte: RecorteVeste, lado: number) {
  let doArquivo = amostras.get(img)
  if (!doArquivo) { doArquivo = new Map(); amostras.set(img, doArquivo) }
  const chave = recorte.join(',') + '/' + lado
  let amostra = doArquivo.get(chave)
  if (!amostra) {
    amostra = document.createElement('canvas')
    amostra.width = amostra.height = lado
    parteDaArte(amostra.getContext('2d')!, img, recorte, 0, 0, lado, lado)
    doArquivo.set(chave, amostra)
  }
  return c.createPattern(amostra, 'repeat')
}

function material(c: CanvasRenderingContext2D, img: HTMLImageElement, p: Path2D, m: typeof COLETE, x: number, y: number, w: number, h: number) {
  c.save()
  c.clip(p)
  c.fillStyle = m.cor
  c.fillRect(x, y, w, h)
  c.globalAlpha = .62
  const textura = amostraDeTecido(c, img, m.tecido, 59)
  if (textura) { c.fillStyle = textura; c.fillRect(x, y, w, h) }
  c.globalAlpha = 1
  const curva = c.createLinearGradient(x, y, x + w, y)
  curva.addColorStop(0, m.sombra + 'af')
  curva.addColorStop(.22, m.sombra + '21')
  curva.addColorStop(.48, '#fff1dc14')
  curva.addColorStop(.75, m.sombra + '0d')
  curva.addColorStop(1, m.sombra + 'ae')
  c.fillStyle = curva
  c.fillRect(x, y, w, h)
  c.restore()
}

export function vestirColeteDeCampo(img: HTMLImageElement, m: Measure, tronco: HTMLCanvasElement,
  corpo: string, acessorios: readonly string[], escala: number) {
  const tecido = COLETE
  const curvas = corpo === 'gota' ? CURVAS.gota : CURVAS.regular
  const raioDoOlho = Math.max(14, m.largura(m.faceY) * .055)
  const nuca = Math.max(m.neckY - 12, m.faceY + raioDoOlho * 3.25 + 8)
  const piso = Math.min(H - 9, m.apoioPes + H * .015)
  const torso = piso - nuca
  if (torso <= 0) return null

  // A Coleção v2 mostra só os slots públicos atuais. Um acessório do retrato pode cruzar a gola.
  const golaSobreposta = acessorios.some(id => ['lenco-neblina', 'gola-de-veludo', 'lacinho-menta', 'gravata', 'cachecol', 'cachecol-listrado', 'bandana'].includes(id))
  const peito = m.largura(nuca + torso * .19)
  const barraDoCorpo = Object.hasOwn(BARRA, corpo) ? BARRA[corpo] : BARRA.seixo
  const barraOriginal = nuca + torso * barraDoCorpo
  const densidade = Math.min(1, escala * (window.devicePixelRatio || 1))
  const barra = Math.min(barraOriginal, m.base - torso * .052)
  const yGola = nuca + torso * (golaSobreposta ? .099 : corpo === 'gota' ? .014 : -.014)
  const ombro = Math.max(m.faceY + raioDoOlho * 3.02, yGola - torso * (golaSobreposta ? .019 : .055))
  const cava = Math.max(ombro + 22, Math.min(yGola + torso * .246, barra - torso * .24))
  const base = barra + torso * .028
  const cinturaY = cava + (barra - cava) * .53
  const fio = Math.max(4, torso * .022)
  const tecidoQuadro = tecidoEm(m, densidade, ombro - fio * 3, base + fio * 2)
  const { c } = tecidoQuadro
  const meio = m.cx
  const aoLado = (lado: number) => {
    const x = (y: number, fator: number) => meio + lado * m.largura(y) * fator
    const apoio = meio + lado * Math.min(m.largura(ombro) * .423, Math.abs((lado < 0 ? m.shoulderL : m.shoulderR).x - meio) * .97)
    const axila = x(cava, .434)
    const flanco = x(cinturaY, curvas.cintura)
    const curva = x(barra - torso * curvas.volta, curvas.cintura)
    const barraX = meio + (curva - meio) * (1 - curvas.volta)
    const abertura = meio + lado * Math.min(peito * .27, m.largura(yGola) * .225)
    return { apoio, axila, flanco, curva, barraX, abertura }
  }
  const e = aoLado(-1), d = aoLado(1)
  const decote = yGola + torso * .182

  const contorno = new Path2D()
  contorno.moveTo(e.abertura, yGola)
  contorno.bezierCurveTo(e.abertura, decote, d.abertura, decote, d.abertura, yGola)
  contorno.quadraticCurveTo(d.apoio - fio, ombro - fio, d.apoio, ombro)
  const cavaDireita = (p: Path2D) => p.bezierCurveTo(
    d.apoio - peito * curvas.cava, ombro + torso * .087,
    d.axila - peito * curvas.cava * .69, cava - torso * .045, d.axila, cava,
  )
  cavaDireita(contorno)
  contorno.bezierCurveTo(d.flanco, cava + (barra - cava) * .25, d.curva, cinturaY, d.curva, barra - torso * curvas.volta)
  contorno.quadraticCurveTo(d.curva, barra, d.barraX, barra)
  contorno.bezierCurveTo(d.barraX - peito * .215, base, e.barraX + peito * .215, base, e.barraX, barra)
  contorno.quadraticCurveTo(e.curva, barra, e.curva, barra - torso * curvas.volta)
  contorno.bezierCurveTo(e.curva, cinturaY, e.flanco, cava + (barra - cava) * .25, e.axila, cava)
  const cavaEsquerda = (p: Path2D) => p.bezierCurveTo(
    e.axila + peito * curvas.cava * .69, cava - torso * .045,
    e.apoio + peito * curvas.cava, ombro + torso * .087, e.apoio, ombro,
  )
  cavaEsquerda(contorno)
  contorno.quadraticCurveTo(e.apoio + fio, ombro - fio, e.abertura, yGola)
  contorno.closePath()

  material(c, img, contorno, tecido, e.flanco - fio * 2, ombro - fio * 2, d.flanco - e.flanco + fio * 4, base - ombro + fio * 4)
  // O recorte traz o zíper e bolsos originais. O tecido próprio dissolve os limites retangulares da amostra.
  const yArte = yGola + (decote - yGola) * .79
  const w = Math.max(peito * .77, (d.barraX - e.barraX) * .867)
  const amostra = tecidoEm(m, densidade, yArte, barra, meio - w * .5, meio + w * .5)
  parteDaArte(amostra.c, img, tecido.frente, meio - w * .5, yArte, w, barra - yArte)
  const a = amostra.caixa
  const desvanece = amostra.c.createLinearGradient(a.x, 0, a.x + a.w, 0)
  desvanece.addColorStop(0, '#0000')
  desvanece.addColorStop(.18, '#000')
  desvanece.addColorStop(.82, '#000')
  desvanece.addColorStop(1, '#0000')
  amostra.c.globalCompositeOperation = 'destination-in'
  amostra.c.fillStyle = desvanece
  amostra.c.fillRect(a.x, a.y, a.w, a.h)
  c.save()
  c.clip(contorno)
  c.drawImage(amostra.tela, a.x, a.y, a.w, a.h)
  c.restore()

  const acabamento = new Path2D()
  acabamento.moveTo(d.apoio, ombro)
  cavaDireita(acabamento)
  acabamento.bezierCurveTo(d.flanco, cava + (barra - cava) * .25, d.curva, cinturaY, d.curva, barra - torso * curvas.volta)
  acabamento.quadraticCurveTo(d.curva, barra, d.barraX, barra)
  acabamento.bezierCurveTo(d.barraX - peito * .215, base, e.barraX + peito * .215, base, e.barraX, barra)
  acabamento.quadraticCurveTo(e.curva, barra, e.curva, barra - torso * curvas.volta)
  acabamento.bezierCurveTo(e.curva, cinturaY, e.flanco, cava + (barra - cava) * .25, e.axila, cava)
  cavaEsquerda(acabamento)
  const abertura = new Path2D()
  abertura.moveTo(e.abertura, yGola)
  abertura.bezierCurveTo(e.abertura, decote, d.abertura, decote, d.abertura, yGola)
  vivoDeCostura(c, abertura, fio * 1.18, tecido.sombra, tecido.debrum, tecido.costura)
  vivoDeCostura(c, acabamento, fio * 1.13, tecido.sombra, tecido.debrum, tecido.costura)
  limitarNaPelucia(c, tronco, m)
  const { tela, caixa } = tecidoQuadro
  return { canvas: tela, y: caixa.y, h: caixa.h }
}

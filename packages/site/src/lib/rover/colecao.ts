import type { PosicaoVisual } from '@/lib/colecao-visual'
import { H, type Measure } from './engine'

export type ArteVestida = { id: string; posicao: Exclude<PosicaoVisual, 'fundo'>; imagem: string }

export function encaixarArteVestida(posicao: 'maos' | 'costas', m: Measure, aspecto: number) {
  const largura = m.largura(m.axila)
  if (posicao === 'maos') {
    // A vista estática de ombro usa a mesma âncora do corpo e não pressupõe gesto.
    const w = Math.min(largura * .43, (m.armEnd - m.axila) * .9)
    return { w, x: m.shoulderR.x - w * .19, y: m.shoulderR.y + w * aspecto * .08 }
  }
  const w = largura * .7
  return { w, x: m.cx - w / 2, y: m.axila - w * aspecto * .32 }
}

// Adapta a costura de tronco do Guarda-roupa do Hangar. Cada faixa da arte se ajusta
// à largura real do corpo e recebe a máscara do torso do próprio renderer.
export function vestirTroncoColecao(img: HTMLImageElement, m: Measure, tronco: HTMLCanvasElement, escala: number) {
  const molde = document.createElement('canvas')
  molde.width = img.naturalWidth
  molde.height = img.naturalHeight
  const origem = molde.getContext('2d', { willReadFrequently: true })!
  origem.drawImage(img, 0, 0)
  const pixels = origem.getImageData(0, 0, molde.width, molde.height).data
  const faixas = Array.from({ length: molde.height }, (_, linha): [number, number] | null => {
    let esquerda = molde.width, direita = 0
    for (let x = 0; x < molde.width; x++) {
      if (pixels[(linha * molde.width + x) * 4 + 3] < 96) continue
      esquerda = Math.min(esquerda, x)
      direita = x + 1
    }
    return direita > esquerda ? [esquerda, direita] : null
  })
  const topo = faixas.findIndex(Boolean)
  const base = faixas.findLastIndex(Boolean)
  const r = Math.max(14, m.largura(m.faceY) * .055)
  const y = Math.max(m.neckY - 10, m.faceY + r * 3.2 + 11)
  const h = (m.base + H * .012 - y) * .78
  if (topo < 0 || base <= topo || h <= 0) return null

  const canvas = document.createElement('canvas')
  const densidade = Math.min(1, escala * (window.devicePixelRatio || 1))
  canvas.width = Math.max(1, Math.round(m.W * densidade))
  canvas.height = Math.max(1, Math.round(h * densidade))
  const ctx = canvas.getContext('2d')!
  const pesos = [1, 3, 5, 6, 5, 3, 1]
  for (let linha = 0; linha < canvas.height; linha++) {
    const t = (linha + .5) / canvas.height
    const f = Math.round(topo + t * (base - topo))
    const faixa = faixas[f]
    if (!faixa) continue
    const largura = pesos.reduce((s, peso, i) => s + peso * m.largura(y + t * h + (i - 3) * 10), 0) / 24
    const ombro = Math.min(t / .29, 1)
    const cava = .77 + .19 * ombro * ombro * (3 - 2 * ombro)
    const w = largura * cava * canvas.width / m.W
    ctx.drawImage(img, faixa[0], f, faixa[1] - faixa[0], 1, (canvas.width - w) / 2, linha, w, 1)
  }
  const sombra = ctx.createLinearGradient(0, 0, canvas.width, 0)
  sombra.addColorStop(0, '#151f467d')
  sombra.addColorStop(.27, '#15244214')
  sombra.addColorStop(.48, '#fff5e321')
  sombra.addColorStop(.68, '#16264600')
  sombra.addColorStop(1, '#111d427d')
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = sombra
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(tronco, 0, y, m.W, h, 0, 0, canvas.width, canvas.height)
  return { canvas, y, h }
}

import { expect, test } from 'vitest'
import { lerColecaoPublicaVisual, lerPreferenciaColecaoVisual } from '@/lib/colecao-visual'

test('o leitor v2 não aceita uma camada sem ficha pública, duplicata, ou posição de outro tipo', () => {
  const pecas = [{ id:'qa-veste', nome:'Veste', tipo:'veste', raridade:'incomum', equipada:false, visual:{ imagem:'/colecao/qa-veste.webp' }}]
  const boa = { id:'qa-veste', posicao:'tronco' }
  expect(lerColecaoPublicaVisual({ pecas })).toEqual({ pecas, visual:[] })
  expect(lerColecaoPublicaVisual({ pecas, visual:[boa] })).toEqual({ pecas, visual:[boa] })
  expect(lerColecaoPublicaVisual({ pecas, visual:[boa,boa] })).toBeNull()
  expect(lerColecaoPublicaVisual({ pecas, visual:[{...boa,id:'privada'}] })).toBeNull()
  expect(lerColecaoPublicaVisual({ pecas, visual:[{...boa,posicao:'maos'}] })).toBeNull()
  expect(lerPreferenciaColecaoVisual({ visivel:false,visual:true,destaques:[] })).toBeNull()
})

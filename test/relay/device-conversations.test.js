// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { fresh } from '../helpers/network.js'
import { approve } from '../helpers/world.js'
import { MESSAGE_REQUIRES_APPROVAL, createObject, generateCipherKeyPair } from '../../packages/protocol/src/index.js'
import { deviceService } from '../../packages/relay/src/device-service.js'

test('only conversation parties can read, select a report and block an actual friendship',()=>{
  const w=fresh({mensagens:true})
  const a=w.rover(),b=w.rover(),outsider=w.rover()
  function write(actor,kind,body) {
    const obj=createObject({v:'0.4',tipo:kind,autor:actor.uid,criadoEm:w.m.relogio.agora,
      previo:null,corpo:body,chavePrivada:actor.rede.chavePrivada})
    const env={objeto:obj}
    if (MESSAGE_REQUIRES_APPROVAL[kind]) env.aprovacao=approve(actor,obj,{aprovadoEm:w.m.relogio.agora})
    return w.rele.aceitar(env)
  }
  for (const actor of [a,b]) write(actor,'chave-de-cifra',{chave:generateCipherKeyPair().publicKey})
  w.amigos(a,b)
  const channel=write(a,'conversa-pedir',{alvo:b.uid,texto:'Can we talk about the garden?'}).id
  write(b,'conversa-decidir',{conversa:channel,decisao:'aceitar'})
  const {conversations:c,offers}=deviceService(w.rele,{issuerKey:generateKeyPairSync('ed25519').publicKey,
    confirm:async()=>{throw Error()},allowed:()=>true,current:()=>true,validateRequest:()=>true,resolveRequest:()=>false,
    media:()=>null,gallery:()=>[],selected:r=>r.records})
  assert.equal(c.list(a.uid)[0].channel,channel)
  assert.equal(c.resolve(b.uid,channel).other,a.uid)
  assert.throws(()=>c.resolve(outsider.uid,channel))
  assert.throws(()=>c.report(a.uid,channel,[]))
  assert.deepEqual(c.report(a.uid,channel,['selected']),['selected'])
  const claim={uid:a.uid,handle:a.handle,epoch:1,intent:'a'.repeat(22),revision:1,base:0,kind:'claim',
    deadline:w.m.relogio.agora*1000+60000,body:{reference:channel,manifest:'1'.repeat(64),from:b.uid}}
  assert.throws(()=>offers.offer(a.uid,{...claim,body:{...claim.body,from:outsider.uid}}))
  offers.offer(a.uid,claim)
  assert.equal(offers.verifyRequest(claim),true)
  assert.equal(c.block(a.uid,channel).blocked,true)
  assert.equal(offers.verifyRequest(claim),false)
  assert.throws(()=>c.resolve(b.uid,channel))
  assert.deepEqual(c.list(b.uid),[])
})

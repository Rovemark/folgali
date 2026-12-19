// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign,randomBytes} from 'node:crypto'
import {fresh} from '../helpers/network.js'
import {deviceService} from '../../packages/relay/src/device-service.js'
import {hashOf} from '../../packages/relay/src/device-actions.js'
const unique=()=>randomBytes(18).toString('base64url')
function setup() {
  const w=fresh({mensagens:true})
  const person=w.rover(),peer=w.rover()
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const now=()=>w.rele.relogio()*1000
  const state={result:'approved',active:true}
  const issuer=(a,n)=>{
    if(!state.active)throw Error('Revoked')
    const expires=now()+3000,result=state.result
    const data=Buffer.from(JSON.stringify(['social-grant/v1',n,hashOf(a),result,expires]))
    return {expires,result,signature:sign(null,data,privateKey).toString('base64url')}
  }
  const service=deviceService(w.rele,{issuerKey:publicKey,confirm:issuer,relayHost:'local',now})
  const {uid}=person
  const actor={uid,handle:w.rele.perfil(uid).handle,epoch:1,roverId:'pipa'}
  const action=(kind,body)=>({uid,handle:actor.handle,epoch:1,kind,body,base:0,revision:1,deadline:now()+60000,intent:unique()})
  return {w,actor,peer,person,service,state,issuer,action}
}
for(const result of ['approved','refused']) {
  test('exact pending community notification: '+result,async()=>{
    const {w,person,peer,actor,state,issuer,service:{domain,offers,relay}}=setup()
    const group=w.comunidade(person,{acesso:'moderada'})
    w.entra(peer,group)
    domain.collect(offers,actor)
    const [a]=offers.pending(actor.uid)
    assert.equal(domain.detail(a)[1],group)
    state.result=result
    await relay.apply(a,issuer)
    assert.equal(!!w.s.papel(group,peer.uid),result==='approved')
    assert.equal(offers.pending(actor.uid).length,0)
  })
  test('ownership transfer: '+result,async()=>{
    const {w,person,peer,actor,state,issuer,service:{domain,offers,relay}}=setup()
    const group=w.comunidade(person)
    w.entra(peer,group)
    domain.offer(offers,actor,'claim',group,peer.uid,group,unique())
    const [a]=offers.pending(actor.uid)
    await assert.rejects(relay.apply({...a,body:{...a.body,from:person.uid}},issuer))
    state.result=result
    await relay.apply(a,issuer)
    assert.equal(w.s.papel(group,peer.uid)==='dono',result==='approved')
    assert.equal(w.s.papel(group,person.uid)==='dono',result==='refused')
    assert.equal(offers.verifyRequest(a),false)
  })
}
test('profile, approved portrait, authenticated feed and removal',async()=>{
  const {w,person,peer,actor,issuer,action,service:{relay}}=setup()
  const portrait=relay.gallery()[0].id
  await relay.apply(action('profile',{name:'Pipa',bio:'Garden',portrait}),issuer)
  const {uid}=actor
  assert.equal(w.rele.perfil(uid).nome,'Pipa')
  assert.equal(w.rele.perfil(uid).retrato.galeria,portrait)
  const post=action('post',{text:'Hello',visibility:'friends',media:null})
  await relay.apply(post,issuer)
  assert.deepEqual(w.rele.postsOf(uid).devicePosts,[])
  w.amigos(person,peer,0)
  const [row]=w.rele.postsOf(uid,{credencial:w.como(peer)}).devicePosts
  assert.equal(row.device.texto,'Hello')
  assert.throws(()=>w.s.postDetail(row.device.id))
  assert.equal(w.s.postDetail(row.device.id,{credencial:w.como(peer)}).device.id,row.device.id)
  await relay.apply({...action('remove',{post:post.intent}),base:1},issuer)
  assert.deepEqual(w.rele.postsOf(uid,{credencial:w.como(peer)}).devicePosts,[])
})

for(const result of ['approved','refused'])test('a closure binds the owner and the group, '+result,async()=>{
  const {w,person,actor,state,issuer,service:{domain,offers,relay}}=setup()
  const group=w.comunidade(person)
  domain.offer(offers,actor,'claim',group,actor.uid,group,unique())
  const [a]=offers.pending(actor.uid)
  assert.equal(domain.detail(a)[7],'close')
  state.result=result
  await relay.apply(a,issuer)
  const row=w.rele.store.db.prepare('SELECT encerrada_em FROM comunidades WHERE id=?').get(group)
  assert.equal(row.encerrada_em!==null,result==='approved')
  assert.equal(offers.verifyRequest(a),false)
})

test('device pages skip hidden rows and never repeat an arrival above the cursor',async()=>{
  const {w,actor,issuer,action,service:{relay,feed}}=setup()
  for(const text of ['first','second','third','fourth'])await relay.apply(action('post',{text,visibility:'public',media:null}),issuer)
  const {deviceNext,devicePosts}=feed.page(w.rele,null,{uid:actor.uid,limit:2})
  assert.deepEqual(devicePosts.map(i=>i.device.texto),['fourth','third'])
  await relay.apply(action('post',{text:'fifth',visibility:'public',media:null}),issuer)
  const next=feed.page(w.rele,null,{uid:actor.uid,before:deviceNext,limit:2})
  assert.deepEqual(next.devicePosts.map(i=>i.device.texto),['second','first'])
  assert.equal(next.deviceNext,null)
  assert.throws(()=>feed.page(w.rele,null,{before:-1}))
})

test('a selected report persists only the reference, once',()=>{
  const {w,actor,peer,service:{domain}}=setup()
  const input={uid:actor.uid,other:peer.uid,channel:'private',records:['chosen']}
  domain.selected(input)
  domain.selected(input)
  const rows=w.rele.store.db.prepare('SELECT * FROM denuncias_de_mensagem').all()
  assert.equal(rows.length,1)
  assert.equal(rows[0].texto,'')
  assert.equal(rows[0].autor_do_alvo,peer.uid)
  assert.ok(!JSON.stringify(rows).includes('chosen'))
})

test('missing live policy cannot reopen the legacy queue after a restart',async()=>{
  const {deviceOptions}=await import('../../packages/relay/src/device-options.js')
  const {w,actor}=setup()
  assert.deepEqual(deviceOptions(w.rele,{}),{})
  w.rele.store.db.prepare("INSERT INTO device_state VALUES(?,'limits',1,1,'{}')").run(actor.uid)
  assert.throws(()=>deviceOptions(w.rele,{}),/Missing identity/)
})

test('device reports reach moderation only for readable posts and leave with the post', async () => {
  const {w, person, peer, actor, issuer, action, service: {relay}} = setup()
  const post = visibility => action('post', {text: 'Garden', visibility, media: null})
  const visible = post('public')
  await relay.apply(visible, issuer)
  await relay.apply(post('friends'), issuer)
  w.amigos(person, peer, 0)
  const [privateRow, publicRow] = w.rele.postsOf(actor.uid, {credencial: w.como(peer)}).devicePosts
  for (const {device} of [privateRow, publicRow]) {
    assert.deepEqual(w.rele.visitorReport(device.id, {motivo: 'spam'}), {estado: 'recebida'})
  }
  assert.deepEqual(w.rele.listReports().map(r => r.alvo), [publicRow.device.id])
  w.does(peer, 'denuncia', {alvo: privateRow.device.id, motivo: 'spam'})
  assert.deepEqual(w.rele.listReports().map(r => r.alvo), [privateRow.device.id, publicRow.device.id])
  await relay.apply({...action('remove', {post: visible.intent}), base: 1}, issuer)
  assert.deepEqual(w.rele.listReports().map(r => r.alvo), [privateRow.device.id])
})

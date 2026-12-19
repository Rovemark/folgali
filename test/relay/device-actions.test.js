import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { deviceActions } from '../../packages/relay/src/device-actions.js'

const hash = s => createHash('sha256').update(s).digest('hex')
const a = { uid:'rvr_'+'a'.repeat(22),handle:'lua',intent:'j'.repeat(22),epoch:10,revision:1,
  base:0,kind:'post',body:{text:'Hello',visibility:'public',media:hash('photo')},deadline:5000 }
function setup() {
  const db = new DatabaseSync(':memory:')
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const f = { active:true, bytes:Buffer.from('photo'), writes:0, time:1000 }
  const relay = deviceActions({ db, issuerKey:publicKey,
    confirm:(action,nonce)=>{
      assert.ok(f.active && !f.revoked)
      return issue(action,nonce)
    }, now:()=>f.time, media:()=>f.bytes,
    current:()=>f.active, validateRequest:()=>true, project:()=>{ f.writes++; return true } })
  function issue(r,nonce) {
    const digest = hash(JSON.stringify(['rover-hangar/social/v1',r.uid,r.handle,r.epoch,r.intent,r.revision,r.base,r.deadline,r.kind,Object.values(r.body)]))
    const grant = JSON.stringify(['social-grant/v1',nonce,digest,'approved',4000])
    return { result:'approved', expires:4000, signature:sign(null,Buffer.from(grant),privateKey).toString('base64url') }
  }
  return { f,relay,issue }
}
test('one publication and one receipt on concurrent submissions and a lost response', async () => {
  const {f,relay,issue} = setup()
  const result = await Promise.all([relay.apply(a,issue),relay.apply(a,issue)])
  assert.deepEqual(result[0],relay.receipt(a.uid,a.intent))
  assert.equal(f.writes,1)
  await assert.rejects(relay.apply({...a,body:{...a.body,text:'another'}},issue))
  await relay.apply({...a,kind:'remove',intent:'k'.repeat(22),base:1,body:{post:a.intent}},issue)
  assert.equal(relay.receipt(a.uid,a.intent).result,'removed')
})
test('a changed byte after review, another author, expiry and revocation all stop publication', async () => {
  for (const change of ['media','author','time','active']) {
    const {f,relay,issue} = setup()
    await assert.rejects(relay.apply(a,(r,n)=>{
      if(change==='media') f.bytes[1]++
      if(change==='time') f.time=4000
      if(change==='active') f.active=false
      return issue(change==='author'?{...r,uid:'someone_else'}:r,n)
    }))
    assert.equal(f.writes,0)
  }
})
test('profile compare and swap, a stale limit, a second host and an offline revocation', async () => {
  const {f,relay,issue} = setup()
  const profile={...a,kind:'profile',body:{name:'Lua',bio:'Hi',portrait:null}}
  await relay.apply(profile,issue)
  assert.equal(relay.state(a.uid,'profile').body.name,'Lua')
  await assert.rejects(relay.apply({...profile,intent:'k'.repeat(22)},issue))
  await relay.apply({...a,kind:'limits',intent:'l'.repeat(22),body:{daily:2,until:5000,posts:1,chats:2,reactions:3,votes:4}},issue)
  const visit={uid:a.uid,epoch:10,host:'cloud',slot:'morning',version:1}
  relay.visit(visit)
  assert.equal(relay.canAct(visit),true)
  assert.equal(relay.spend(visit,'posts','first',()=>true),true)
  assert.throws(()=>relay.spend(visit,'posts','second',()=>true))
  assert.throws(()=>relay.spend(visit,'chats','first',()=>true))
  assert.throws(()=>relay.visit({...visit,host:'mac'}))
  assert.throws(()=>relay.visit({...visit,version:2,slot:'evening'}))
  f.active=false
  assert.equal(relay.canAct(visit),false)
})
test('the device feed honors visibility, moderation and removal',async()=>{
  const {deviceFeed}=await import('../../packages/relay/src/device-feed.js')
  const db=new DatabaseSync(':memory:')
  let visible=true
  const feed=deviceFeed({db,visible:()=>visible,allowed:()=>true,friends:(_,reader)=>reader==='friend'})
  const action={...a,body:{...a.body,visibility:'friends'}}
  assert.equal(feed.project(action,'approved',db),true)
  assert.deepEqual(feed.posts(a.uid),[])
  assert.equal(feed.posts(a.uid,'friend')[0].text,'Hello')
  visible=false
  assert.deepEqual(feed.posts(a.uid,'friend'),[])
  visible=true
  assert.ok(feed.project({...a,kind:'remove',body:{post:a.intent}},'approved',db))
  assert.deepEqual(feed.posts(a.uid,'friend'),[])
})
test('the personal inbox acknowledges an exact trusted offer, without disclosing the text twice',async()=>{
  const {deviceOffers}=await import('../../packages/relay/src/device-offers.js')
  const {hashOf}=await import('../../packages/relay/src/device-actions.js')
  const db=new DatabaseSync(':memory:')
  let active=true
  const offers=deviceOffers({db,eligible:()=>active,now:()=>1})
  const claim={...a,kind:'claim',body:{reference:'thread',from:'rvr_'+'b'.repeat(22),manifest:hash('private')}}
  assert.throws(()=>offers.offer('other',claim))
  offers.offer(a.uid,claim)
  assert.deepEqual(offers.pending(a.uid),[claim])
  assert.deepEqual(offers.pending('other'),[])
  assert.throws(()=>offers.acknowledge(a.uid,a.intent,'forged'))
  assert.equal(offers.verifyRequest({...claim,kind:'request'}),false)
  offers.acknowledge(a.uid,a.intent,hashOf(claim))
  assert.deepEqual(offers.pending(a.uid),[])
  assert.equal(offers.verifyRequest(claim),true)
  active=false
  assert.equal(offers.verifyRequest(claim),false)
})

test('revocation at the issuer between proof and commit wins over a stale local allow',async()=>{
  const {f,relay,issue}=setup()
  await assert.rejects(relay.apply(a,(action,nonce)=>{
    const grant=issue(action,nonce)
    f.revoked=true
    return grant
  }))
  assert.equal(f.active,true)
  assert.equal(f.writes,0)
  assert.equal(relay.receipt(a.uid,a.intent),null)
})

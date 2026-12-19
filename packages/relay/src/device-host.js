// SPDX-License-Identifier: AGPL-3.0-or-later
import {randomBytes,verify} from 'node:crypto'
import {verifySignature} from '../../protocol/src/keys.js'
const requireLive=ok=>{if(!ok)throw Error('Host unavailable')}
const budgets={postagem:'posts',resposta:'chats',recado:'chats','resposta-forum':'chats',reacao:'reactions',seta:'votes'}
const period=90*60000
const stamp=()=>randomBytes(24).toString('base64url')

// A network key identifies a producer, never a personal signer. Commands are
// scoped to that author. Every use rechecks the signer of the limits.
export function deviceHost(instance,{relay,offers,domain},{confirm,issuerKey,now=Date.now}) {
  const db=instance.store.db
  db.exec('CREATE TABLE IF NOT EXISTS device_host_nonce(id TEXT PRIMARY KEY,until INTEGER)')
  return async function execute({uid,op,at,nonce,data,signature}) {
    const started=performance.now()
    instance._sync()
    const key=instance.social.roverVisible(uid,instance.relogio())?.chave
    const bytes=Buffer.from(JSON.stringify([uid,op,at,nonce,data]))
    requireLive(key && Number.isSafeInteger(at) && Math.abs(at-now())<15000 &&
      /^[a-zA-Z0-9_-]{32}$/.test(nonce) && verifySignature('rover-network/host/v1\n',bytes,signature,key))
    db.prepare('DELETE FROM device_host_nonce WHERE until<=?').run(now())
    db.prepare('INSERT INTO device_host_nonce VALUES (?,?)').run(nonce,at+15000)
    const policy=relay.state(uid,'limits')
    const scheduled=['reserve','current','write'].includes(op)
    const limit=scheduled?db.prepare("SELECT hash FROM device_actions WHERE uid=? AND kind='limits' AND result='approved' ORDER BY seq DESC LIMIT 1").get(uid):null
    requireLive(!scheduled||limit)
    const challenge=stamp()
    const digest=limit?.hash??null
    const {actor,signature:proof}=await confirm({kind:'host',uid,digest},challenge)
    requireLive(actor.uid===uid && verify(null,Buffer.from(JSON.stringify(['social-host/v1',challenge,digest,actor])),
      issuerKey,Buffer.from(proof,'base64url')) && performance.now()-started<750)
    requireLive(instance.social.roverVisible(uid,instance.relogio())?.chave===key)
    const {epoch,handle}=actor
    if(op==='status')return {uid,epoch,handle,version:policy.version,slot:String(Math.floor(now()/period))}
    if(op==='offer') {
      requireLive(data.uid===uid && data.kind==='post' && data.handle===handle && data.epoch===epoch &&
        data.base===0 && data.revision===1 && data.body.visibility==='public' && (data.body.media===null || /^[a-f0-9]{64}$/.test(data.body.media)) && typeof data.body.text==='string' &&
        data.body.text.trim() && data.body.text.length<=2000 &&
        !/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(data.body.text) && /^[a-zA-Z0-9_-]{16,128}$/.test(data.intent))
      requireLive(db.prepare('SELECT COUNT(*) n FROM device_offers WHERE uid=? AND deadline>?').get(uid,now()).n<100)
      return offers.offer(uid,data)
    }
    if(op==='claim' || op==='close') {
      requireLive(/^[a-zA-Z0-9_-]{16,128}$/.test(data.intent))
      requireLive(op==='close' ? data.peer===null : data.peer!==uid)
      return domain.offer(offers,actor,'claim',data.community,op==='close'?uid:data.peer,data.community,data.intent)
    }
    const lease=data.lease
    requireLive(scheduled && lease.uid===uid && lease.epoch===epoch && lease.version===policy.version &&
      /^([a-zA-Z0-9_-]{1,128})$/.test(lease.host))
    if(op==='reserve') {
      requireLive(lease.slot===String(Math.floor(now()/period)))
      return relay.visit(lease)
    }
    if(op==='current')return relay.canAct(lease)
    const object=data.envelope.objeto
    requireLive(object.autor===uid && Object.hasOwn(budgets,object.tipo))
    return instance.aceitar(data.envelope,write=>{
      requireLive(performance.now()-started<750)
      relay.spend(lease,budgets[object.tipo],object.id,()=>{
        write()
        requireLive(performance.now()-started<750)
        return true
      })
    })
  }
}

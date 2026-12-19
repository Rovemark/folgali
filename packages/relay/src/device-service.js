// SPDX-License-Identifier: AGPL-3.0-or-later
import { deviceActions } from './device-actions.js'
import { deviceConversations } from './device-conversations.js'
import { deviceOffers } from './device-offers.js'
import {deviceHost} from './device-host.js'
import { deviceDomain } from './device-domain.js'
import { deviceFeed } from './device-feed.js'

// Internal service boundary. The public HTTP server does not accept grants,
// caller-provided clocks, membership, or a request for a different reader.
export function deviceService(instance, policy) {
  const {social,store,mensagens}=instance
  const domain=deviceDomain(instance,policy)
  const {issuerKey,confirm,allowed,current,validateRequest,resolveRequest,media,gallery,selected}={...domain,...policy}
  if (!mensagens || !issuerKey || ![confirm,allowed,current,validateRequest,resolveRequest,media,gallery,selected]
      .every(fn=>typeof fn==='function')) throw new Error('Device policy unavailable')
  const seconds=()=>instance.relogio()
  const db=store.db
  const feed=deviceFeed({
    db,allowed,resolveRequest,
    removeReports: (uid, intent) => db.prepare(
      'DELETE FROM denuncias WHERE alvo IN (SELECT id FROM device_public WHERE uid=? AND intent=?)'
    ).run(uid, intent),
    visible:(uid,viewer)=>Boolean(social.roverVisible(uid,seconds())) &&
      (!viewer || viewer===uid || !social.blockBetween(uid,viewer)),
    friends:(uid,viewer)=>Boolean(social.activeFriendship(uid,viewer)),
  })
  const conversations=deviceConversations(mensagens,selected,seconds)
  const offers=deviceOffers({db,now:()=>seconds()*1000,eligible:a=>{
    if (a.kind==='post') return allowed(a)
    if (!policy.validateRequest) {
      try {return validateRequest(a)===true} catch {return false}
    }
    try {
      const channel=conversations.resolve(a.uid,a.body.reference)
      return channel.active && channel.other===a.body.from && validateRequest(a)===true
    } catch { return false }
  }})
  db.exec('CREATE TABLE IF NOT EXISTS device_enrolled(uid TEXT PRIMARY KEY)')
  function enroll(a,profile) {
    const o=profile.objeto
    if(store.rover(a.uid) || o.autor!==a.uid || o.tipo!=='perfil' || o.previo!==null ||
      profile.atestado.handle!==a.handle || o.corpo.nome!==a.body.name || o.corpo.sobre!==a.body.bio ||
      o.corpo.descricao!=='' || o.corpo.grafo!=='publico' || !Array.isArray(o.corpo.exigirAprovacao) ||
      o.corpo.exigirAprovacao.length!==0 || Object.keys(o.corpo).length!==5 || !db.isTransaction)throw Error('Invalid initial profile')
    instance.aceitar(profile,write=>write())
    db.prepare('INSERT INTO device_enrolled VALUES(?)').run(a.uid)
  }
  const relay=deviceActions({db,enroll,issuerKey,confirm,current,validateRequest:offers.verifyRequest,media,gallery,project:feed.project,
    now:policy.now??Date.now})
  instance.deviceFeed=feed
  instance.fromPhone=uid=>!!db.prepare('SELECT 1 FROM device_enrolled WHERE uid=?').get(uid)
  instance.requiresVisit=uid=>relay.state(uid,'limits').version>0
  const host=deviceHost(instance,{relay,offers,domain},policy)
  return {relay,host,conversations,feed,offers,domain,verifyRequest:offers.verifyRequest}
}

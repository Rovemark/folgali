// SPDX-License-Identifier: AGPL-3.0-or-later
import { hashOf } from './device-actions.js'

// Only a verified domain producer has the offer port. Readers cannot inject an
// inbound request. Keep the sealed reference until the personal inbox commits.
export function deviceOffers({db,eligible,now=Date.now}) {
  db.exec(`CREATE TABLE IF NOT EXISTS device_offers (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, intent TEXT, digest TEXT,
    deadline INTEGER, action TEXT, delivered INTEGER, UNIQUE(uid,intent))`)
  function check(ok) {
    if(!ok) throw new Error('Invalid social proposal')
  }
  function offer(uid,input) {
    const a=structuredClone(input)
    check(a.uid===uid && ['request','claim','post'].includes(a.kind) &&
      a.revision===1 && a.deadline>now() && a.deadline<=now()+86400000)
    const digest=hashOf(a)
    check(eligible(a)===true)
    const known=db.prepare('SELECT digest FROM device_offers WHERE uid=? AND intent=?').get(uid,a.intent)
    if(known) check(known.digest===digest)
    else db.prepare('INSERT INTO device_offers(uid,intent,digest,deadline,action) VALUES(?,?,?,?,?)')
      .run(uid,a.intent,digest,a.deadline,JSON.stringify(a))
    return {intent:a.intent,revision:a.revision}
  }
  function verifyRequest(a) {
    const item=db.prepare('SELECT digest,deadline FROM device_offers WHERE uid=? AND intent=?').get(a.uid,a.intent)
    return Boolean(item && item.deadline>now() && item.digest===hashOf(a) && eligible(a)===true)
  }
  function pending(uid,intent=null) {
    db.prepare('DELETE FROM device_offers WHERE deadline<=?').run(now())
    return db.prepare(`SELECT action FROM device_offers WHERE uid=? AND delivered IS NULL AND
      (? IS NULL OR intent=?) ORDER BY seq LIMIT 30`).all(uid,intent,intent)
      .map(row=>JSON.parse(row.action)).filter(verifyRequest)
  }
  function acknowledge(uid,intent,digest) {
    const r=db.prepare('UPDATE device_offers SET delivered=?,action=NULL WHERE uid=? AND intent=? AND digest=?')
      .run(now(),uid,intent,digest)
    check(r.changes===1)
    return true
  }
  return {offer,pending,verifyRequest,acknowledge}
}

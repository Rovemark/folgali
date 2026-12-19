// SPDX-License-Identifier: AGPL-3.0-or-later
// Device posts have an issuer proof, not a legacy signature. Never manufacture a
// legacy envelope. Resolve visibility and moderation again for every feed read.
import {createHash} from 'node:crypto'
const publicId=(uid,intent)=>'ob_'+createHash('sha256').update(JSON.stringify(['device/public/v1',uid,intent])).digest('base64url')
export function deviceFeed({db, visible, friends, allowed, resolveRequest, removeReports}) {
  db.exec(`CREATE TABLE IF NOT EXISTS device_posts (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, intent TEXT, audience TEXT,
    text TEXT, media TEXT, UNIQUE(uid,intent))`)
  db.exec(`CREATE TABLE IF NOT EXISTS device_public(id TEXT PRIMARY KEY,uid TEXT,intent TEXT,UNIQUE(uid,intent))`)
  const index=db.prepare('INSERT OR IGNORE INTO device_public VALUES (?,?,?)')
  for(const row of db.prepare('SELECT uid,intent FROM device_posts EXCEPT SELECT uid,intent FROM device_public').all())
    index.run(publicId(row.uid,row.intent),row.uid,row.intent)
  function project(action,result,connection) {
    if (connection!==db) return false
    const {uid,kind,body,intent}=action
    if (kind==='request'||kind==='claim') return resolveRequest(action,result,connection)===true
    if (result!=='approved') return false
    if (kind==='remove') {
      removeReports?.(uid, body.post)
      db.prepare('DELETE FROM device_public WHERE uid=? AND intent=?').run(uid,body.post)
      return db.prepare('DELETE FROM device_posts WHERE uid=? AND intent=?').run(uid,body.post).changes===1
    }
    if (!visible(uid) || allowed(action)!==true) return false
    if (kind==='profile') return true
    if (kind!=='post') return false
    db.prepare('INSERT INTO device_posts(uid,intent,audience,text,media) VALUES(?,?,?,?,?)')
      .run(uid,intent,body.visibility,body.text,body.media)
    index.run(publicId(uid,intent),uid,intent)
    return true
  }
  function profile(uid) {
    if (!visible(uid)) return null
    const row=db.prepare("SELECT body,version FROM device_state WHERE uid=? AND kind='profile'").get(uid)
    return row?{...JSON.parse(row.body),revision:row.version}:null
  }
  function posts(uid,viewer=null,cursor=0) {
    if (!visible(uid,viewer)) return []
    const canReadAll=viewer===uid || (viewer!==null && friends(uid,viewer)===true)
    return db.prepare(`SELECT seq,intent,audience,text,media FROM device_posts WHERE uid=? AND
      (audience='public' OR ?=1) AND (?=0 OR seq<?) ORDER BY seq DESC LIMIT 30`)
      .all(uid,Number(canReadAll),cursor,cursor).map(row=>({...row}))
  }
  db.exec('CREATE INDEX IF NOT EXISTS device_media ON device_posts(media) WHERE media IS NOT NULL')
  db.exec('CREATE INDEX IF NOT EXISTS device_by_author ON device_posts(uid,seq)')
  function publicMedia(instance,hash) {
    const rows=db.prepare(`SELECT p.uid,i.id FROM device_posts p JOIN device_public i USING(uid,intent)
      WHERE media=? AND audience='public'`).iterate(hash)
    for(const row of rows) {
      if(visible(row.uid,null) && !instance.store.bloqueado('objeto',row.id))return true
    }
    return false
  }
  function page(instance,viewer,{uid=null,id=null,limit=20,before=null}={}) {
    if(!Number.isSafeInteger(limit)||limit<1||limit>50 ||
      (before!==null && (!Number.isSafeInteger(before)||before<1)))throw Error('Invalid page')
    const rows=db.prepare(`SELECT p.*,i.id,a.decided FROM device_posts p JOIN device_public i USING(uid,intent)
      JOIN device_actions a USING(uid,intent) WHERE a.result='published'
      AND p.seq<? ${id === null ? '' : 'AND i.id=?'} ${uid === null ? '' : 'AND p.uid=?'}
      AND (p.audience='public' OR ? IS NOT NULL) ORDER BY p.seq DESC`)
      .iterate(before??Number.MAX_SAFE_INTEGER,...(id === null ? [] : [id]),...(uid === null ? [] : [uid]),viewer??null)
    const devicePosts=[]
    let last=null
    for(const row of rows) {
      if (!visible(row.uid,viewer) || instance.store.bloqueado('objeto',row.id) ||
        (row.audience!=='public' && viewer!==row.uid && (!viewer||!friends(row.uid,viewer))))continue
      if(!uid && !id && !instance.perfil(row.uid).listado)continue
      if(viewer && instance.social.euSilenciei(viewer,row.uid))continue
      let images=[]
      if(row.media) {
        if(!instance.midia)continue
        images=db.prepare(`SELECT hash,largura,altura,formato,'' alt FROM midia
          WHERE hash=? AND NOT EXISTS(SELECT 1 FROM midia_recusadas WHERE hash=?)`).all(row.media,row.media)
        if(!images.length)continue
      }
      if(devicePosts.length===limit)return {devicePosts,deviceNext:last}
      last=row.seq
      devicePosts.push({device:{id:row.id,texto:row.text,criadaEm:new Date(row.decided).toISOString()},
        autor:instance.social.resumo(row.uid),imagens:images})
    }
    return {devicePosts,deviceNext:null}
  }
  const read=(instance,viewer,options)=>page(instance,viewer,options).devicePosts
  return {project,profile,posts,read,page,publicMedia}
}

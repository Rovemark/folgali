// Opt-in device lane. The issuer is pinned by the operator, never supplied by
// a caller. Only opaque requests, public data and issuer signatures reach here.
import { createHash, randomBytes, verify } from 'node:crypto'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
function check(value) {
  if (!value) throw Object.assign(new Error('Social revision unavailable'), { status: 409 })
}
export function hashOf(a) {
  const names = { post:['text','visibility','media'], profile:['name','bio','portrait'],
    limits:['daily','until','posts','chats','reactions','votes'], remove:['post'], inbox:['device','key'],
    request:['reference','from','manifest'], claim:['reference','from','manifest'] }
  check(Object.hasOwn(names,a.kind) && Object.keys(a).length === 9 && a.body &&
    Object.keys(a.body).length === names[a.kind].length && names[a.kind].every(k => Object.hasOwn(a.body,k)))
  return sha(JSON.stringify(['rover-hangar/social/v1', a.uid, a.handle, a.epoch, a.intent, a.revision,
    a.base, a.deadline, a.kind, names[a.kind].map(k => a.body[k])]))
}
export function deviceActions({ db, issuerKey, now = Date.now, project, confirm, enroll, validateRequest, media, gallery = () => [], current }) {
  db.exec(`CREATE TABLE IF NOT EXISTS device_actions(
    seq INTEGER PRIMARY KEY, uid TEXT, intent TEXT, revision INTEGER, hash TEXT, kind TEXT,
    action TEXT, result TEXT, decided INTEGER, UNIQUE(uid,intent));
    CREATE TABLE IF NOT EXISTS device_state(uid TEXT, kind TEXT, version INTEGER, epoch INTEGER,
      body TEXT, PRIMARY KEY(uid,kind));
    CREATE TABLE IF NOT EXISTS device_visits(uid TEXT, slot TEXT, epoch INTEGER, version INTEGER,
      host TEXT, started INTEGER, PRIMARY KEY(uid,slot));
    CREATE TABLE IF NOT EXISTS device_spend(uid TEXT, intent TEXT, category TEXT, started INTEGER, PRIMARY KEY(uid,intent));
    CREATE TABLE IF NOT EXISTS device_requests(uid TEXT, reference TEXT, intent TEXT, PRIMARY KEY(uid,reference));`)
  function atomic(work) {
    db.exec('BEGIN IMMEDIATE')
    try { const r = work(); db.exec('COMMIT'); return r }
    catch (e) { db.exec('ROLLBACK'); throw e }
  }
  function state(uid, kind) {
    const r = db.prepare('SELECT version,epoch,body FROM device_state WHERE uid=? AND kind=?').get(uid,kind)
    return r ? { ...r, body: JSON.parse(r.body) } : { version:0, epoch:null, body:null }
  }
  function receipt(uid, intent) {
    const r = db.prepare('SELECT intent,revision,hash,result,decided FROM device_actions WHERE uid=? AND intent=?').get(uid,intent)
    return r ? { ...r } : null
  }
  function activity(uid, cursor = 0) {
    check(Number.isSafeInteger(cursor) && cursor >= 0)
    return db.prepare(`SELECT seq,intent,revision,kind,result,decided,
        CASE WHEN result='published' THEN json_extract(action,'$.text') END AS text FROM device_actions
      WHERE uid=? AND (?=0 OR seq<?) ORDER BY seq DESC LIMIT 30`).all(uid,cursor,cursor).map(r=>({...r}))
  }
  function checkBase(a) {
    const { uid, kind, body } = a
    if (kind === 'profile' && body.portrait !== null) check(gallery(uid).some(p=>p.id===body.portrait))
    if (kind === 'profile' || kind === 'limits') check(state(uid,kind).version === a.base)
    if (kind === 'request' || kind === 'claim') {
      check(!db.prepare('SELECT 1 FROM device_requests WHERE uid=? AND reference=?').get(uid,body.manifest))
      check(validateRequest(a) === true)
    }
    if (kind === 'remove') {
      const post = db.prepare("SELECT revision,result FROM device_actions WHERE uid=? AND intent=? AND kind='post'").get(uid,body.post)
      check(post?.result === 'published' && post.revision === a.base)
    }
    if (kind === 'post' && body.media !== null) {
      const bytes = media(uid,body.media)
      check(bytes instanceof Uint8Array && sha(bytes) === body.media)
    }
  }
  async function apply(input, issue, nonce = randomBytes(24).toString('base64url'),profile) {
    const a = structuredClone(input)
    const { uid, intent, kind, body, revision } = a
    const hash = hashOf(a)
    const previous = receipt(uid,intent)
    if (previous) { check(previous.hash === hash); return previous }
    checkBase(a)
    const { expires, result, signature } = await issue(a,nonce)
    const bytes = Buffer.from(JSON.stringify(['social-grant/v1',nonce,hash,result,expires]))
    check(['approved','refused'].includes(result) && verify(null,bytes,issuerKey,Buffer.from(signature,'base64url')))
    const started=performance.now()
    check(typeof confirm==='function')
    const challenge=randomBytes(24).toString('base64url')
    const fresh=await confirm(structuredClone(a),challenge)
    const liveExpiry=fresh.expires
    const material=Buffer.from(JSON.stringify(['social-grant/v1',challenge,hash,result,liveExpiry]))
    check(fresh.result===result && Number.isSafeInteger(liveExpiry) &&
      verify(null,material,issuerKey,Buffer.from(fresh.signature,'base64url')))
    return atomic(() => {
      const t = now()
      check(Number.isSafeInteger(expires) && t < expires && expires <= t+5000 && t < a.deadline)
      const prior = receipt(uid,intent)
      if (prior) { check(prior.hash === hash); return prior }
      checkBase(a)
      if(profile) {
        check(kind==='profile' && a.base===0 && result==='approved' && typeof enroll==='function')
        enroll(a,profile)
      }
      check(current(a, hash) === true)
      check(now()<liveExpiry && performance.now()-started<750)
      let status = result
      if (kind === 'request' || kind === 'claim')
        db.prepare('INSERT INTO device_requests VALUES (?,?,?)').run(uid,body.manifest,intent)
      if (result === 'approved' && (kind === 'limits' || kind === 'profile')) {
        db.prepare('INSERT OR REPLACE INTO device_state VALUES (?,?,?,?,?)')
          .run(uid,kind,a.base+1,a.epoch,JSON.stringify(body))
      }
      // The domain projection must be synchronous, on this SQLite connection.
      // A queued or rejected write must never be called a publication.
      if (['request','claim'].includes(kind) || (result === 'approved' && ['post','profile','remove'].includes(kind))) {
        check(project(a,result,db) === true)
        if (kind === 'post') status = 'published'
        if (kind === 'remove') {
          db.prepare("UPDATE device_actions SET result='removed',action=NULL WHERE uid=? AND intent=?").run(uid,body.post)
          status = 'removed'
        }
      }
      db.prepare(`INSERT INTO device_actions(uid,intent,revision,hash,kind,action,result,decided)
        VALUES (?,?,?,?,?,?,?,?)`).run(uid,intent,revision,hash,kind,
          status === 'published' ? JSON.stringify(body) : null,status,t)
      check(now()<Math.min(expires,liveExpiry) && performance.now()-started<750)
      return receipt(uid,intent)
    })
  }
  function visit({uid,epoch,version,host,slot}) {
    return atomic(() => {
      const t = now()
      const limit = state(uid,'limits')
      check(limit.version === version && limit.epoch === epoch && limit.body?.until > t)
      check(current({uid,epoch,host,slot,kind:'visit'},null) === true)
      const start = t - t % 86400000
      const used = db.prepare('SELECT COUNT(*) n FROM device_visits WHERE uid=? AND started>=?').get(uid,start).n
      const last=db.prepare('SELECT MAX(started) t FROM device_visits WHERE uid=?').get(uid)
      check(used < limit.body.daily && (last.t===null || t-last.t>=5400000))
      db.prepare('INSERT INTO device_visits VALUES (?,?,?,?,?,?)').run(uid,slot,epoch,version,host,t)
      return { uid,epoch,version,host,slot,until:Math.min(t+300000,limit.body.until) }
    })
  }
  function canAct({ uid, epoch, version, host, slot }) {
    const limit = state(uid,'limits')
    return limit.epoch === epoch && limit.version === version && limit.body.until > now() &&
      !!db.prepare('SELECT 1 FROM device_visits WHERE uid=? AND slot=? AND host=? AND epoch=? AND version=? AND started>?')
        .get(uid,slot,host,epoch,version,now()-300000) && current({uid,epoch,host,slot,kind:'visit'},null) === true
  }
  // Called in the same transaction as the corresponding relay write.
  function spend(lease,category,intent,write) {
    return atomic(()=>{
      check(canAct(lease) && ['posts','chats','reactions','votes'].includes(category))
      const t=now()
      const limit=state(lease.uid,'limits').body[category]
      const {n}=db.prepare('SELECT COUNT(*) n FROM device_spend WHERE uid=? AND category=? AND started>=?')
        .get(lease.uid,category,t-t%86400000)
      check(n<limit)
      db.prepare('INSERT INTO device_spend VALUES (?,?,?,?)').run(lease.uid,intent,category,t)
      check(write(db)===true)
      return true
    })
  }
  return { spend, media, gallery, state, receipt, activity, apply, visit, canAct }
}

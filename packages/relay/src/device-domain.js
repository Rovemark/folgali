// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash } from 'node:crypto'
import { cleanImage, MEDIA_LIMITS } from '../../protocol/src/index.js'
import { checkLeak } from './leak.js'

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const requireActive=ok=>{ if(!ok) throw new Error('Social object unavailable') }

// The community, exact object and names shown at review are all bound to the
// decision. Joining a community does not require a private conversation.
export function deviceDomain(instance,{relayHost}) {
  const {store,social}=instance
  const db=store.db
  const now=()=>instance.relogio()
  db.exec(`CREATE TABLE IF NOT EXISTS device_community(
    uid TEXT,intent TEXT,material TEXT,decision TEXT,PRIMARY KEY(uid,intent))`)
  function material(uid,kind,community,peer,object) {
    const group=social.comunidade(community)
    if(kind==='claim' && peer===uid && group && object===community) {
      social.requireRole(community,uid,'dono')
      return [kind,community,group.nome,uid,'','',object,'close']
    }
    const person=social.resumo(peer)
    requireActive(group && person?.handle && social.roverVisible(peer,now()) &&
      peer!==uid && !social.blockBetween(uid,peer))
    if(kind==='claim') {
      social.requireRole(community,uid,'dono')
      requireActive(social.papel(community,peer))
    } else {
      social.requireRole(community,uid,'moderador')
      requireActive(db.prepare('SELECT 1 FROM pedidos_de_entrada WHERE comunidade=? AND uid=? AND objeto=?').get(community,peer,object))
    }
    return [kind,community,group.nome,peer,person.nome||person.handle,person.handle,object]
  }
  function detail(a) {
    const item=db.prepare('SELECT material FROM device_community WHERE uid=? AND intent=? AND decision IS NULL').get(a.uid,a.intent)
    if(!item)return null
    const [kind,community,,peer,,,object]=JSON.parse(item.material)
    const fields=material(a.uid,kind,community,peer,object)
    requireActive(a.kind===kind && a.body.from===peer && a.body.reference===object &&
      a.body.manifest===digest(fields) && JSON.stringify(fields)===item.material)
    return fields
  }
  function offer(offers,actor,kind,group,peer,object,intent) {
    const {uid,handle,epoch}=actor
    const fields=material(uid,kind,group,peer,object)
    const proposal={uid,handle,epoch,intent,kind,revision:1,base:0,deadline:now()*1000+86400000,
      body:{reference:object,from:peer,manifest:digest(fields)}}
    const prior=db.prepare('SELECT decision,material FROM device_community WHERE uid=? AND intent=?').get(uid,intent)
    if(prior) {
      requireActive(!prior.decision && prior.material===JSON.stringify(fields))
      return {intent,revision:1}
    }
    store.transaction(()=>{
      db.prepare('INSERT INTO device_community VALUES (?,?,?,NULL)').run(uid,intent,JSON.stringify(fields))
      offers.offer(uid,proposal)
    })
    return {intent,revision:1}
  }
  function collect(offers,actor) {
    requireActive(relayHost && actor.roverId)
    const scope=digest([relayHost,actor.uid])
    const rows=social.pendingJoinNotices(actor.uid,{antes:null,limite:100},now())
    for(const n of rows.itens) {
      if(!n.pedido || !n.origem || !n.comunidade)continue
      const intent=digest(['folgali/inbox/v1',actor.roverId,scope,n.seq])
      offer(offers,actor,'request',n.comunidade,n.origem.uid,n.pedido,intent)
    }
  }
  function resolveRequest(a,result,connection) {
    requireActive(connection===db && db.isTransaction && ['approved','refused'].includes(result))
    const [kind,community,,peer,,,object]=detail(a)
    const yes=result==='approved'
    const obj={id:object,autor:a.uid}
    if(kind==='request') {
      social.r_comunidade_gestao({...obj,corpo:{comunidade:community,alvo:peer,pedido:object,
        acao:yes?'aprovar-pedido':'recusar-pedido',motivo:null}},now()).depois({agora:now()})
    } else if(yes && peer===a.uid) {
      social.r_comunidade_posse({...obj,corpo:{comunidade:community,acao:'encerrar'}},now()).depois({agora:now()})
    } else if(yes) {
      social.r_comunidade_posse({...obj,corpo:{comunidade:community,acao:'transferir',novoDono:peer}},now()).depois({agora:now()})
    }
    return db.prepare('UPDATE device_community SET decision=? WHERE uid=? AND intent=? AND decision IS NULL')
      .run(result,a.uid,a.intent).changes===1
  }
  function selected({uid,other,channel,records}) {
    const pseudonym=instance._pseudonym(uid)
    const t=now()
    store.transaction(()=>{
      for(const [window,max] of instance.rates.denuncia) {
        const {n}=db.prepare('SELECT count(*) n FROM denuncias_de_mensagem WHERE pseudonimo=? AND criado_em>?').get(pseudonym,t-window)
        requireActive(n+records.length<=max)
      }
      // Only references verified as received by the reporter. Do not pass
      // private text off as a signed disclosure from the legacy protocol.
      for(const record of records) db.prepare(`INSERT OR IGNORE INTO denuncias_de_mensagem
        (mensagem,autor_do_alvo,motivo,texto,pseudonimo,criado_em) VALUES(?,?,?,?,?,?)`)
        .run(digest([channel,record]),other,'device-message','',pseudonym,t)
    })
    return {reported:records.length}
  }
  function stage(uid,data) {
    requireActive(instance.midia && social.roverVisible(uid,now()) && typeof data==='string' &&
      data.length<=5592406 && /^[A-Za-z0-9_-]+$/.test(data))
    const bytes=Buffer.from(data,'base64url')
    requireActive(bytes.length<=MEDIA_LIMITS.bytesMax && bytes.toString('base64url')===data)
    const clean=cleanImage(bytes)
    requireActive(clean.ok)
    instance.midia.checkDeviceUpload(clean.hash,uid)
    return instance.midia.finishUpload(clean.hash,uid,clean.bytes)
  }
  function media(uid,hash) {
    requireActive(instance.midia && social.roverVisible(uid,now()) &&
      !db.prepare('SELECT 1 FROM midia_recusadas WHERE hash=?').get(hash))
    // Never authorize a private preview by knowledge of a public hash.
    const staged=db.prepare('SELECT 1 FROM midia_envios WHERE uid=? AND hash=? AND em>?')
      .get(uid,hash,now()-MEDIA_LIMITS.pendenteS)
    const published=db.prepare('SELECT 1 FROM device_posts WHERE uid=? AND media=?').get(uid,hash)
    if(staged || published)return instance.midia.readAsOperator(hash).bytes
    requireActive(db.prepare('SELECT 1 FROM imagens WHERE autor=? AND hash=?').get(uid,hash))
    return instance.midia.ler(hash).bytes
  }
  function allowed(a) {
    const b=a.body
    checkLeak(a.kind==='profile'?{tipo:'perfil',corpo:{nome:b.name,descricao:b.bio}}:
      {tipo:'postagem',corpo:{texto:b.text,topicos:[]}},{ligado:true,onRefuse:instance.aoRecusarVazamento})
    if(a.kind==='post' && b.media)media(a.uid,b.media)
    return true
  }
  return {registered:uid=>!!store.rover(uid),stage,detail,offer,collect,resolveRequest,validateRequest:a=>!!detail(a),allowed,selected,media,
    gallery:()=>instance.galeria().retratos.map(({id,url,alt})=>({id,url,name:alt.pt,alt})),
    current:a=>{const r=social.roverVisible(a.uid,now());return !!r && (a.kind==='visit'||r.handle===a.handle)}}
}

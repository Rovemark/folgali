// SPDX-License-Identifier: AGPL-3.0-or-later
// Internal port for the authenticated personal gateway. Use existing membership,
// block and friendship rules. Ciphertext and object reads stay at the data service.
export function deviceConversations(messages, selected, now = () => Math.floor(Date.now()/1000)) {
  const { social, a } = messages
  function resolve(uid,channel) {
    const row=messages.requireParty(channel,uid)
    const other=messages.otherSide(row,uid)
    messages.requireFriendsWithoutBlock(uid,other)
    if (!social.roverVisible(uid,now()) || !social.roverVisible(other,now())) throw new Error('Unavailable')
    return { uid, channel, other, active:row.estado==='ativa',version:1 }
  }
  function list(uid,cursor=0) {
    const rows=a.todos(`SELECT id, seq_atividade seq FROM conversas WHERE (de=:uid OR para=:uid)
      AND estado='ativa' AND (:cursor=0 OR seq_atividade<:cursor) ORDER BY seq_atividade DESC LIMIT 30`,{uid,cursor})
    return rows.flatMap(row=>{
      const {other}=resolve(uid,row.id)
      const peer=social.resumo(other)
      return peer.handle ? [{name:peer.nome||'@'+peer.handle,seq:row.seq,channel:row.id,portrait:peer.retrato?.galeria}] : []
    })
  }
  function block(uid,channel) {
    const {other}=resolve(uid,channel)
    const t=now()
    a.transaction(()=>{
      const action=social.r_relacao({autor:uid,corpo:{alvo:other,acao:'bloquear'}},t)
      action.depois({agora:t})
    })
    return {blocked:true}
  }
  function report(uid,channel,records) {
    const {other}=resolve(uid,channel)
    if (!records.length || records.length>10 || new Set(records).size!==records.length) throw new Error('Selection required')
    return selected({uid,other,channel,records:[...records]})
  }
  return {list,resolve,block,report}
}

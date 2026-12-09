// SPDX-License-Identifier: AGPL-3.0-or-later
// Notifications: one fact per row, no text. The row stores only ids and the type; whoever reads opens the object, and the read obeys
// the visibility of now. Nobody is notified by a rover they muted or blocked, and a mention by a non-friend has an hourly cap.
import { DEFAULT_PAGE, BURST_AGAINST_TARGET, TIMES, extractMentions } from '../../protocol/src/index.js'
import { Base, ACTION_TYPES } from './social-base.js'

export const NOTIFICATION_TYPES = Object.freeze([
  'recado', 'pedido-de-amizade', 'amizade-aceita', 'depoimento-para-aceitar', 'depoimento-aceito', 'resposta-no-topico',
  'resposta-a-voce', 'citacao', 'mencao', 'convite-comunidade', 'pedido-de-entrada', 'entrada-aprovada', 'entrada-recusada', 'selo-recebido',
  'removido-por-responsavel', 'apelacao-recebida', 'apelacao-decidida', 'expulso', 'banido', 'posse-recebida', 'resolveu',
  'novo-seguidor',
  // 0.4.0: private messages (only with the feature on; no object, only the origin)
  'conversa-pedido', 'conversa-aceita',
  // 0.11.0 part 4: an event you said you go to (or maybe) changed its when or where, or was cancelled
  'evento-editado', 'evento-cancelado'
])
const MAX_RETENTION = 500

export class Notifications extends Base {
  /**
   * Creates the notification if it fits: the recipient exists and is visible, is not the author, did not mute or block the origin.
   */
  notify(dest, type, { origem: origin = null, objeto: object = null, comunidade: community = null, pagina: page = null } = {}, now, happenedAt = now) {
    if (!dest || dest === origin || !this.roverVisible(dest, now)) return
    if (origin && (this.blockBetween(dest, origin) || this.euSilenciei(dest, origin))) return
    this.a.executar(
      'INSERT INTO notificacoes (dest, tipo, origem, objeto, comunidade, pagina, em) VALUES (:dest, :tipo, :origem, :objeto, :comunidade, :pagina, :agora)',
      { dest, tipo: type, origem: origin, objeto: object, comunidade: community, pagina: page, agora: happenedAt }
    )
  }

  /** Give a newly authorized moderator only the active requests for this community. Keep any existing receipt on reappointment. */
  notifyNewModerator(uid, community, now) {
    const pending = this.a.todos(
      `SELECT p.uid, p.objeto, p.em FROM pedidos_de_entrada p
       WHERE p.comunidade = :community AND p.em >= :cutoff
         AND NOT EXISTS (
           SELECT 1 FROM notificacoes n WHERE n.dest = :uid AND n.tipo = 'pedido-de-entrada'
             AND n.comunidade = p.comunidade AND n.origem = p.uid AND n.em = p.em
             AND (p.objeto IS NULL OR n.objeto = p.objeto)
         )
       ORDER BY p.em, p.uid`,
      { uid, community, cutoff: now - TIMES.notificationRetentionS }
    )
    for (const request of pending) {
      if (!this.roverVisible(request.uid, now)) continue
      this.notify(uid, 'pedido-de-entrada', { origem: request.uid, objeto: request.objeto, comunidade: community }, now, request.em)
    }
  }

  /** A membership outcome belongs to the applicant even when the moderator's identity must stay hidden. */
  notifyJoinApproval(dest, moderator, object, community, now) {
    const origin = this.blockBetween(dest, moderator) || this.euSilenciei(dest, moderator) ? null : moderator
    this.notify(dest, 'entrada-aprovada', { origem: origin, objeto: object, comunidade: community }, now)
  }

  /**
   * Mentions in the text of an object. The handle must exist; whoever cannot read the space where the text is gets no notice.
   * `leitorDe(uid)` says whether the mentioned person can read the content (closed community).
   */
  mencoes(text, { origem: origin, objeto: object, comunidade: community = null, pagina: page = null, alreadyNotified = new Set() }, now) {
    for (const handle of extractMentions(text)) {
      const r = this.a.roverByHandle(handle)
      if (!r || r.uid === origin || alreadyNotified.has(r.uid)) continue
      if (community) {
        const using = this.comunidade(community)
        if (!using || !this.canReadCommunity(using, r.uid)) continue
      }
      if (!this.activeFriendship(origin, r.uid)) {
        const recent = this.contar("FROM notificacoes WHERE dest = :dest AND tipo = 'mencao' AND em > :desde", { dest: r.uid, desde: now - 3600 })
        if (recent >= BURST_AGAINST_TARGET.strangerMentionsPerHour) continue
      }
      this.notify(r.uid, 'mencao', { origem: origin, objeto: object, comunidade: community, pagina: page }, now)
      alreadyNotified.add(r.uid)
    }
  }

  /** Keeps only the latest 500 and the last 90 days. */
  clearNotifications(now) {
    this.a.executar('DELETE FROM notificacoes WHERE em < :corte', { corte: now - TIMES.notificationRetentionS })
    this.a.executar(
      'DELETE FROM notificacoes WHERE seq IN (SELECT seq FROM (SELECT seq, ROW_NUMBER() OVER (PARTITION BY dest ORDER BY seq DESC) AS pos FROM notificacoes) WHERE pos > :max)',
      { max: MAX_RETENTION }
    )
  }

  /** Lists a rover's notifications, newest first. The `objeto` becomes null if the reader can no longer read what it points to. */
  listar(uid, { antes: before = null, limite: limit = DEFAULT_PAGE }, now) {
    const lines = this.a.todos(
      'SELECT * FROM notificacoes WHERE dest = :uid AND (:antes IS NULL OR seq < :antes) ORDER BY seq DESC LIMIT :limite',
      { uid, antes: before, limite: limit + 1 }
    )
    return this.noticePage(lines, limit, uid, now)
  }

  /** Replay retained notices for this recipient's current role. Pre-upgrade requests match the latest notice from their recorded second. */
  pendingJoinNotices(uid, { antes: before, limite: limit }, now) {
    const rows = this.a.todos(
      `SELECT n.*, p.objeto AS pedidoExato FROM notificacoes n
       JOIN pedidos_de_entrada p ON p.comunidade = n.comunidade AND p.uid = n.origem AND p.em = n.em
       JOIN membros m ON m.comunidade = p.comunidade AND m.uid = n.dest AND m.papel IN ('dono', 'moderador')
       WHERE n.dest = :uid AND n.tipo = 'pedido-de-entrada' AND n.em >= :corte AND (:antes IS NULL OR n.seq < :antes)
         AND (n.objeto = p.objeto OR (p.objeto IS NULL AND n.seq = (
           SELECT MAX(previous.seq) FROM notificacoes previous
           WHERE previous.dest = n.dest AND previous.tipo = n.tipo AND previous.origem = p.uid
             AND previous.comunidade = p.comunidade AND previous.em = p.em
         )))
       ORDER BY n.seq DESC`,
      { uid, antes: before, corte: now - TIMES.notificationRetentionS }
    )
    const lines = []
    for (const n of rows) {
      if (!this.comunidade(n.comunidade) || !this.roverVisible(n.origem, now) || this.blockBetween(uid, n.origem) || this.euSilenciei(uid, n.origem)) continue
      lines.push(n)
      if (lines.length > limit) break
    }
    return this.noticePage(lines, limit, uid, now)
  }

  noticePage(lines, limit, uid, now) {
    const items = lines.slice(0, limit).map((n) => {
      const readable = n.objeto ? this.objectVisibleForNotification(n, uid, now) : null
      const maySeeCommunity = n.comunidade && this.canReadCommunityOrInvite(n.comunidade, uid)
      const maySeeRequest = n.tipo !== 'pedido-de-entrada' || (maySeeCommunity && ['dono', 'moderador'].includes(this.papel(n.comunidade, uid)))
      const community = maySeeRequest && maySeeCommunity ? n.comunidade : null
      const page = n.pagina && this.pagina(n.pagina) ? n.pagina : null
      return {
        seq: n.seq,
        tipo: n.tipo,
        em: n.em,
        origem: n.origem && maySeeRequest && n.tipo !== 'selo-recebido' ? this.resumo(n.origem) : null,
        objeto: readable ? n.objeto : null,
        ...(maySeeRequest && n.tipo === 'pedido-de-entrada' && n.pedidoExato ? { pedido: n.pedidoExato } : {}),
        comunidade: community,
        pagina: page,
        lugar: this.noticePlace(community, page),
        topico: readable ? this.noticeTopic(n.objeto) : null
      }
    })
    return { itens: items, proximo: lines.length > limit ? lines[limit - 1].seq : null }
  }

  /** `{ tipo, id, nome }` of the place of the notice, or `null`. Both ids already passed the read rule of whoever receives it. */
  noticePlace(community, page) {
    if (community) return { tipo: 'comunidade', id: community, nome: this.comunidade(community).nome }
    if (page) return { tipo: 'pagina', id: page, nome: this.pagina(page).nome }
    return null
  }

  /** The topic the notice leads to: the topic itself, or the topic of a forum reply. The object was already taken as readable. */
  noticeTopic(objectId) {
    const l = this.a.objeto(objectId)
    const id = l?.tipo === 'topico' ? l.id : l?.tipo === 'resposta-forum' ? l.ctx : null
    const t = id ? this.topico(id) : null
    return t ? { id: t.id, titulo: t.titulo } : null
  }

  /** Is the object of a notification still readable? An action (which has no envelope) never is: the client uses the context. */
  objectVisibleForNotification(n, uid, now) {
    const l = this.a.objeto(n.objeto)
    if (!l || ACTION_TYPES.includes(l.tipo)) return false
    if (l.removido_em !== null || l.oculto_em !== null) return false
    if (l.tipo === 'depoimento' && l.estado !== 'aceito' && l.alvo !== uid && l.autor !== uid) return false
    return this.readableSpace(l, uid) && this.roverVisible(l.autor, now) !== null
  }

  canReadCommunityOrInvite(communityId, uid) {
    const using = this.comunidade(communityId)
    return using !== null && (this.canReadCommunity(using, uid) || this.convidado(using.id, uid))
  }

  contagem(uid, since) {
    return this.contar('FROM notificacoes WHERE dest = :uid AND seq > :desde', { uid, desde: since })
  }
}


// SPDX-License-Identifier: AGPL-3.0-or-later
// Search index (SQLite FTS5) and tag usage. Both are read copies of the content, and leave with it: whoever deletes a
// topic deletes the index row and the tags. Visibility is NOT decided here (search filters at read time).
import { extractHashtags } from '../../protocol/src/index.js'
import { Notifications } from './social-notifications.js'

export class Index extends Notifications {
  // Keep the existing FTS table. The context on these three new kinds holds
  // exact tags, so a prefix match never turns #art into #artist.
  indexConversation(line, replace = true) {
    if (!line || !['postagem', 'resposta', 'resposta-forum'].includes(line.tipo)) return
    if (replace) this.unindex(line.tipo, line.id)
    if (!line.envelope || line.removido_em !== null || line.oculto_em !== null) return
    const value = this.rele.edicoes.currentContent(line)
    const title = value.titulo ?? ''
    const tags = this.tagsOf(value.tags, title, value.texto)
    this.a.executar('INSERT INTO busca (tipo, ref, ctx, titulo, corpo) VALUES (:kind, :id, :tags, :title, :body)',
      { kind: line.tipo, id: line.id, tags: ' ' + tags.join(' ') + ' ', title, body: value.texto + ' ' + value.tags.join(' ') })
  }

  backfillConversations() {
    this.a.transaction(() => {
      let after = 0
      for (;;) {
        const batch = this.a.todos(
          `SELECT * FROM objetos WHERE tipo IN ('postagem','resposta','resposta-forum')
           AND removido_em IS NULL AND oculto_em IS NULL AND envelope IS NOT NULL AND seq > :after
           AND id NOT IN (SELECT ref FROM busca WHERE tipo IN ('postagem','resposta','resposta-forum'))
           ORDER BY seq LIMIT 500`, { after })
        for (const row of batch) this.indexConversation(row, false)
        if (batch.length < 500) break
        after = batch.at(-1).seq
      }
    })
  }

  refreshEdit(id) {
    const edit = this.a.objeto(id)
    if (edit?.tipo === 'edicao') this.indexConversation(this.a.objeto(edit.alvo))
  }

  index(type, ref, ctx, title, body) {
    this.unindex(type, ref)
    this.a.executar('INSERT INTO busca (tipo, ref, ctx, titulo, corpo) VALUES (:tipo, :ref, :ctx, :titulo, :corpo)', { tipo: type, ref, ctx, titulo: title, corpo: body })
  }

  unindex(type, ref) { this.a.executar('DELETE FROM busca WHERE tipo = :tipo AND ref = :ref', { tipo: type, ref }) }

  /** The declared tags plus the hashtags in the texts, lowercase and without repeats. */
  tagsOf(declared, ...texts) {
    const all = new Set(declared)
    for (const t of texts) for (const tag of extractHashtags(t).tags) all.add(tag)
    return [...all]
  }

  recordTags(object, author, ctx, tags, now) {
    this.a.executar('DELETE FROM tags_uso WHERE objeto = :objeto', { objeto: object })
    for (const tag of tags) {
      this.a.executar('INSERT OR IGNORE INTO tags_uso (objeto, tag, autor, ctx, em) VALUES (:objeto, :tag, :autor, :ctx, :agora)', { objeto: object, tag, autor: author, ctx, agora: now })
    }
  }

  deleteTags(object) { this.a.executar('DELETE FROM tags_uso WHERE objeto = :objeto', { objeto: object }) }
}

// SPDX-License-Identifier: AGPL-3.0-or-later
import { randomBytes } from 'node:crypto'

// Only exposed on the authenticated internal service route. Challenges are
// local to the relay instance. Losing a challenge cannot produce a write.
export function deviceRpc({relay,conversations,verifyRequest,offers,domain},now=Date.now) {
  const open=new Map()
  return async function run({op,args}) {
    if (!Array.isArray(args) || args.length>3) throw new Error('Invalid arguments')
    const [first,second]=args
    switch(op) {
      case 'challenge': {
        const t=now()
        for (const [id,item] of open) if (item.until<=t) open.delete(id)
        if(open.size>=1024) throw new Error('Busy')
        const nonce=randomBytes(24).toString('base64url')
        open.set(nonce,{until:t+15000,action:structuredClone(first)})
        return nonce
      }
      case 'commit': {
        const item=open.get(first)
        open.delete(first)
        if (!item || item.until<=now()) throw new Error('Unknown challenge')
        return relay.apply(item.action,()=>second,first,args[2])
      }
      case 'detail': return domain?.detail(first)??null
      case 'pending':
        if(domain && args[2]?.uid===first) domain.collect(offers,args[2])
        return offers.pending(first,second)
      case 'ack': return offers.acknowledge(...args)
      case 'verify': return verifyRequest(first)
      case 'registered': return domain ? domain.registered(first) : true
      case 'stage': return domain.stage(first,second)
      case 'media': return Buffer.from(await relay.media(...args)).toString('base64url')
      case 'gallery': case 'state': case 'receipt': case 'activity': return relay[op](...args)
      case 'list': case 'resolve': case 'block': case 'report': return conversations[op](...args)
      default: throw new Error('Unknown operation')
    }
  }
}

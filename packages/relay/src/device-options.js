// SPDX-License-Identifier: AGPL-3.0-or-later
import {createPublicKey} from 'node:crypto'
import {deviceService} from './device-service.js'
import {deviceRpc} from './device-rpc.js'
import {liveIssuer} from './device-live.js'

export function deviceOptions(relay,env) {
  if(!env.RH_SOCIAL_IDENTITY) {
    // An existing delegation must not become unrestricted on a misconfigured restart.
    const db=relay.store.db
    const active = table => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table) &&
      db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get()
    if (active('device_state') || active('device_enrolled') || active('device_posts') ||
        env.RH_SOCIAL_HOST || env.RH_SOCIAL_RELAY_TOKEN || env.RH_SOCIAL_LIVE_TOKEN || env.RH_SOCIAL_ISSUER_PUBLIC_KEY)
      throw Error('Missing identity for active social policies')
    return {}
  }
  const deviceToken=env.RH_SOCIAL_RELAY_TOKEN
  const credential=env.RH_SOCIAL_LIVE_TOKEN
  const relayHost=env.RH_SOCIAL_HOST
  const origin = new URL(env.RH_SOCIAL_IDENTITY)
  const local = origin.hostname === '127.0.0.1' && relayHost === 'local'
  if (origin.origin !== env.RH_SOCIAL_IDENTITY.replace(/\/$/, '') ||
      (!local && (origin.protocol !== 'https:' || relayHost !== 'folgali.com')) ||
      !relay.acceptsAuthorization) throw Error('Invalid social relay configuration')
  const keys=[deviceToken,credential,env.RELAY_ADMIN_TOKEN,env.RELAY_ROVER_GALLERY_TOKEN].filter(Boolean)
  if(!/^[a-zA-Z0-9_-]{32,128}$/.test(deviceToken??'') || new Set(keys).size!==keys.length ||
      !relayHost || !relay.midia || !relay.mensagens)throw Error('Incomplete social configuration')
  const pem=env.RH_SOCIAL_ISSUER_PUBLIC_KEY??''
  if(!pem.startsWith('-----BEGIN PUBLIC KEY-----'))throw Error('Missing social public key')
  const issuerKey=createPublicKey(pem)
  if(issuerKey.asymmetricKeyType!=='ed25519')throw Error('Invalid social public key')
  const confirm=liveIssuer({origin:env.RH_SOCIAL_IDENTITY,credential})
  const service=deviceService(relay,{issuerKey,relayHost,confirm})
  return {deviceToken,deviceHost:service.host,deviceCall:deviceRpc(service)}
}

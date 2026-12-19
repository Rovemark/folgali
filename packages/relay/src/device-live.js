// SPDX-License-Identifier: AGPL-3.0-or-later
// Independent of the API proof. The relay creates a new challenge for every
// commit, including a retry without a durable receipt. No positive cache.
export function liveIssuer({origin,credential,fetch:send=fetch}) {
  const url=new URL('/interno/social/live',origin)
  if ((url.protocol!=='https:' && !(url.hostname==='127.0.0.1' && url.protocol==='http:')) ||
      !/^[a-zA-Z0-9_-]{32,128}$/.test(credential??'')) throw new Error('Issuer unavailable')
  return async (action,nonce)=>{
    const response=await send(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(750),
      headers:{authorization:'Bearer '+credential,'content-type':'application/json'},
      body:JSON.stringify({action,nonce})})
    if (!response.ok) throw new Error('Authorization unavailable')
    return (await response.json()).dados
  }
}

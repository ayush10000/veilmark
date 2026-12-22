// SPDX-License-Identifier: Apache-2.0
// One atomic acquisition per client across replicas. The shared store only sees
// the configured alias, numeric budgets and a fresh opaque lease ID.
import {Failure} from './pool.mjs'
export const acquireScript = `
local now = redis.call('TIME')
local ms = tonumber(now[1])*1000+math.floor(tonumber(now[2])/1000)
local rpm = tonumber(ARGV[1])
local cap = tonumber(ARGV[2])
local ttl = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf',ms)
local n=tonumber(redis.call('GET',KEYS[1]) or '0')
if n>=rpm then return math.max(1,math.ceil(redis.call('PTTL',KEYS[1])/1000)) end
if redis.call('ZCARD',KEYS[2])>=cap then return 1 end
if KEYS[3] and not redis.call('SET',KEYS[3],'1','NX','PX',125000) then return 61 end
if redis.call('INCR',KEYS[1])==1 then redis.call('PEXPIRE',KEYS[1],60000) end
redis.call('ZADD',KEYS[2],ms+ttl,ARGV[4])
redis.call('PEXPIRE',KEYS[2],math.max(ttl+1000,redis.call('PTTL',KEYS[2])))
return 0
`
export function sharedQuota(config,send=fetch){
 const run=async args=>{
  let res
  try{
   res=await send(config.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(1500),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+config.key},
    body:JSON.stringify(args)})
   if(!res.ok||!res.body)throw Error()
   let length=0
   const chunks=[]
   for await(const b of res.body){
    length+=b.length
    if(length>1024)throw Error()
    chunks.push(b)
   }
   const data=JSON.parse(Buffer.concat(chunks).toString())
   if(data.error||!Number.isInteger(data.result)||data.result<0||data.result>61)throw Error()
   return data.result
  }catch{
   if(res?.body&&!res.body.locked)res.body.cancel().catch(()=>{})
   throw new Failure(503,'quota_unavailable')
  }
 }
 return async(client,id,ttl,nonce)=>{
  const prefix='veilmark:{'+config.namespace+':'+client.id+'}'
  const active=prefix+':active'
  const keys=[prefix+':rpm',active]
  if(nonce)keys.push(prefix+':grant:'+nonce)
  const wait=await run(['EVAL',acquireScript,keys.length,...keys,client.rpm,client.concurrency,ttl,id])
  if(wait===61)throw new Failure(403,'permission_denied')
  return {wait,release:()=>run(['ZREM',active,id])}
 }
}


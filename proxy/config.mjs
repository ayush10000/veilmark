// SPDX-License-Identifier: Apache-2.0
import {createHash,timingSafeEqual} from 'node:crypto'
import {redact} from '../index.mjs'

export const only=(obj,allowed)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&
 Object.keys(obj).every(k=>allowed.includes(k))
export const bounded=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi
function requireValid(test){if(!test)throw Error('Invalid gateway configuration. Check docs/PROXY.md.')}
const digest=s=>createHash('sha256').update(s).digest()
export function configure(raw,env){
 requireValid(only(raw,['provider','clients','workers','timeoutMs','maxConcurrent','sharedQuota']))
 const {provider,clients,workers=2,timeoutMs=30000,maxConcurrent=16}=raw
 requireValid(bounded(workers,1,8)&&bounded(timeoutMs,100,120000)&&bounded(maxConcurrent,1,128))
 requireValid(only(provider,['url','keyEnv','model'])&&typeof provider.model==='string'&&
  /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(provider.model))
 const readKey=name=>{
  requireValid(typeof name==='string'&&/^[A-Z][A-Z0-9_]+$/.test(name))
  const key=env[name]
  requireValid(typeof key==='string'&&/^[!-~]{32,512}$/.test(key))
  return key
 }
 const providerKey=readKey(provider.keyEnv)
 const url=new URL(provider.url)
 requireValid(url.protocol==='https:'&&!url.search&&!url.hash&&!url.username&&!url.password&&url.pathname.endsWith('/chat/completions'))
 requireValid(Array.isArray(clients)&&clients.length>=1&&clients.length<=100)
 const seen=new Set([providerKey]),ids=new Set()
 let quota=null
 if(Object.hasOwn(raw,'sharedQuota')){
  const q=raw.sharedQuota
  requireValid(only(q,['url','keyEnv','namespace'])&&typeof q.namespace==='string'&&/^[a-z0-9_-]{1,48}$/.test(q.namespace))
  const endpoint=new URL(q.url)
  requireValid(endpoint.protocol==='https:'&&!endpoint.search&&!endpoint.hash&&!endpoint.username&&!endpoint.password&&endpoint.pathname==='/')
  const key=readKey(q.keyEnv)
  requireValid(!seen.has(key))
  seen.add(key)
  quota={url:endpoint.href,key,namespace:q.namespace}
 }
 const entries=clients.map(c=>{
  requireValid(only(c,['id','keyEnv','rpm','concurrency','block','terms','maxTokens','roles']))
  const {id,rpm=60,concurrency=2,block=[],terms=[],maxTokens=512,roles=['user','assistant','system','developer']}=c
  requireValid(typeof id==='string'&&/^[a-z0-9_-]{1,40}$/.test(id)&&!ids.has(id))
  requireValid(bounded(rpm,1,60000)&&bounded(concurrency,1,maxConcurrent)&&bounded(maxTokens,1,8192))
  requireValid(Array.isArray(roles)&&roles.length>=1&&roles.length<=4&&new Set(roles).size===roles.length&&
    roles.every(r=>['user','assistant','system','developer'].includes(r)))
  const key=readKey(c.keyEnv)
  requireValid(!seen.has(key)&&key!==id&&id!==providerKey)
  seen.add(key);ids.add(id)
  const policy=structuredClone({block,terms})
  redact('',policy)
  return {id,roles:[...roles],hash:digest(key),policy,rpm,concurrency,maxTokens,active:0,start:0,used:0}
 })
 for(const id of ids)requireValid(!seen.has(id))
 if(quota)requireValid(!seen.has(quota.namespace))
 return {quota,workers,timeoutMs,maxConcurrent,providerKey,url:url.href,model:provider.model,
  authenticate(header){
   if(!/^Bearer [!-~]{32,512}$/.test(header))return null
   const hash=digest(header.slice(7))
   let selected=null
   for(const e of entries)if(timingSafeEqual(hash,e.hash))selected=e
   return selected
  }}
}

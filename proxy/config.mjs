// SPDX-License-Identifier: Apache-2.0
import {configureActions} from './actions.mjs'
import {supportsEndpoint} from './providers.mjs'
import {createHash,timingSafeEqual} from 'node:crypto'
import {redactHybrid} from './context.mjs'
import {redact} from '../index.mjs'

export const only=(obj,allowed)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&
 Object.keys(obj).every(k=>allowed.includes(k))
export const bounded=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi
function requireValid(test){if(!test)throw Error('Invalid gateway configuration. Check docs/PROXY.md.')}
const digest=s=>createHash('sha256').update(s).digest()
export function parseOverlay(bytes){
 if(bytes.length>1048576)throw Error('Policy too large')
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
}
export function configure(raw,env){
 requireValid(only(raw,['provider','clients','workers','timeoutMs','maxConcurrent','sharedQuota','auditKeyEnv','metricsKeyEnv']))
 const {provider,clients,workers=2,timeoutMs=30000,maxConcurrent=16}=raw
 requireValid(bounded(workers,1,8)&&bounded(timeoutMs,100,120000)&&bounded(maxConcurrent,1,128))
 requireValid(only(provider,['url','keyEnv','model','region','kind'])&&typeof provider.model==='string'&&
  /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(provider.model))
 const readKey=name=>{
  requireValid(typeof name==='string'&&/^[A-Z][A-Z0-9_]+$/.test(name))
  const key=env[name]
  requireValid(typeof key==='string'&&/^[!-~]{32,512}$/.test(key))
  return key
 }
 const providerKey=readKey(provider.keyEnv)
 const {kind='openai'}=provider
 const url=new URL(provider.url)
 requireValid(url.protocol==='https:'&&!url.search&&!url.hash&&!url.username&&!url.password&&supportsEndpoint(kind,url,provider.model))
 requireValid(Array.isArray(clients)&&clients.length>=1&&clients.length<=100)
 const seen=new Set([providerKey]),ids=new Set()
 const region=provider.region??'unassigned'
 const alias=v=>typeof v==='string'&&/^[a-z0-9_-]{1,40}$/.test(v)
 requireValid(alias(region))
 const reserve=name=>{
  const k=readKey(name)
  requireValid(!seen.has(k))
  seen.add(k)
  return k
 }
 const auditKey=Object.hasOwn(raw,'auditKeyEnv')?reserve(raw.auditKeyEnv):null
 const metrics=Object.hasOwn(raw,'metricsKeyEnv')?digest(reserve(raw.metricsKeyEnv)):null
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
  requireValid(only(c,['id','keyEnv','rpm','concurrency','block','terms','maxTokens','roles','operations','maxInputBytes','purposes','grantKeyEnv','regions','nextKeyEnv','disabled','strict','ml','assistant','actions']))
  const {id,rpm=60,concurrency=2,block=[],terms=[],maxTokens=512,roles=['user','assistant','system','developer']}=c
  requireValid(typeof id==='string'&&/^[a-z0-9_-]{1,40}$/.test(id)&&!ids.has(id))
  requireValid(bounded(rpm,1,60000)&&bounded(concurrency,1,maxConcurrent)&&bounded(maxTokens,1,8192))
  requireValid(Array.isArray(roles)&&roles.length>=1&&roles.length<=4&&new Set(roles).size===roles.length&&
    roles.every(r=>['user','assistant','system','developer'].includes(r)))
  const key=readKey(c.keyEnv)
  requireValid(!seen.has(key)&&key!==id&&id!==providerKey)
  seen.add(key);ids.add(id)
  const {operations=['chat'],maxInputBytes=131072,disabled=false,strict=true,ml=true}=c
  requireValid(Array.isArray(operations)&&operations.length>0&&operations.length<=10&&
   operations.every(o=>['chat','document','memory','rag','tool','output','assistant','evaluate','propose','decide','governance'].includes(o)))
  requireValid(bounded(maxInputBytes,1,131072)&&typeof disabled==='boolean'&&typeof strict==='boolean'&&typeof ml==='boolean')
  if(Object.hasOwn(c,'regions'))requireValid(Array.isArray(c.regions)&&c.regions.every(alias)&&
   region!=='unassigned'&&c.regions.includes(region))
  const next=Object.hasOwn(c,'nextKeyEnv')?digest(reserve(c.nextKeyEnv)):null
  const grantKey=Object.hasOwn(c,'grantKeyEnv')?reserve(c.grantKeyEnv):null
  if(grantKey)requireValid(Array.isArray(c.purposes)&&c.purposes.length>0&&c.purposes.length<=32&&c.purposes.every(alias))
  else requireValid(!Object.hasOwn(c,'purposes'))
  if(operations.includes('governance')){
   requireValid(operations.length===1&&grantKey&&auditKey&&c.purposes.length===1&&c.purposes[0]==='operations')
  }
  const actionsEnabled=operations.includes('propose')
  requireValid(actionsEnabled===operations.includes('decide')&&actionsEnabled===Object.hasOwn(c,'actions'))
  if(actionsEnabled)requireValid(auditKey&&grantKey&&strict&&ml&&roles.includes('user'))
  const actions=actionsEnabled?configureActions(c.actions,c.purposes,reserve):null
  const enabled=operations.includes('assistant')
  requireValid(enabled===Object.hasOwn(c,'assistant'))
  let assistant=null
  if(enabled){
   const a=c.assistant
   requireValid(grantKey&&strict&&ml&&only(a,['keyEnv','roles','ttl'])&&bounded(a.ttl,30,3600))
   const key=reserve(a.keyEnv)
   requireValid(/^[a-f0-9]{64}$/.test(key)&&Array.isArray(a.roles)&&bounded(a.roles.length,1,32))
   const names=new Set()
   for(const role of a.roles){
    requireValid(only(role,['id','purpose','actions','personalize'])&&alias(role.id)&&!names.has(role.id)&&
     c.purposes.includes(role.purpose)&&typeof role.personalize==='boolean'&&Array.isArray(role.actions)&&
     bounded(role.actions.length,1,2)&&role.actions.every(x=>['chat','last_payment'].includes(x)))
    names.add(role.id)
   }
   assistant={key:Buffer.from(key,'hex'),roles:structuredClone(a.roles),ttl:a.ttl}
  }
  const policy=structuredClone({block,terms,strict})
  const validatePolicy=ml?redactHybrid:redact
  validatePolicy('',policy)
  return {id,actions,assistant,ml,next,base:structuredClone(policy),grantKey,disabled,maxInputBytes,operations:[...operations],purposes:[...(c.purposes||[])],usedGrants:new Map(),roles:[...roles],hash:digest(key),policy,rpm,concurrency,maxTokens,active:0,start:0,used:0}
 })
 for(const id of [...ids,region,provider.model,...entries.flatMap(c=>c.purposes)])requireValid(!seen.has(id))
 if(quota)requireValid(!seen.has(quota.namespace))
 function applyPolicy(changes){
  requireValid(Array.isArray(changes)&&changes.length<=entries.length)
  const staged=new Map()
  for(const change of changes){
   requireValid(only(change,['id','terms','block']))
   const entry=entries.find(e=>e.id===change.id)
   requireValid(entry&&!staged.has(entry))
   const policy=structuredClone(entry.base)
   for(const field of ['terms','block']){
    if(!Object.hasOwn(change,field))continue
    requireValid(Array.isArray(change[field])&&change[field].length<=64)
    policy[field]=[...new Set([...policy[field],...change[field]])]
   }
   const check=entry.ml?redactHybrid:redact
   check('',policy)
   staged.set(entry,policy)
  }
  // Commit the entire snapshot only after all clients validate.
  for(const entry of entries)entry.policy=staged.get(entry)??structuredClone(entry.base)
 }
 return {applyPolicy,kind,metricsEnabled:Boolean(metrics),canScrape:header=>Boolean(metrics&&/^Bearer [!-~]{32,512}$/.test(header)&&timingSafeEqual(metrics,digest(header.slice(7)))),quota,workers,region,auditKey,revoke(id){const e=entries.find(e=>e.id===id);if(e)e.disabled=true;return Boolean(e)},timeoutMs,maxConcurrent,providerKey,url:url.href,model:provider.model,
  authenticate(header){
   if(!/^Bearer [!-~]{32,512}$/.test(header))return null
   const hash=digest(header.slice(7))
   let selected=null
   for(const e of entries){
    const current=timingSafeEqual(hash,e.hash)
    const next=e.next&&timingSafeEqual(hash,e.next)
    if((current||next)&&!e.disabled)selected=e
   }
   return selected
  }}
}

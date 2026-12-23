// SPDX-License-Identifier: Apache-2.0
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto'
import {Failure} from './pool.mjs'

const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const only=(obj,keys)=>record(obj)&&Object.keys(obj).every(k=>keys.includes(k))
const label=v=>typeof v==='string'&&/^[a-z][a-z0-9_]{0,39}$/.test(v)&&v!=='constructor'
const opaque=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{16,96}$/.test(v)
const integer=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max
const requirePolicy=ok=>{if(!ok)throw Error('Invalid action policy')}
const permit=ok=>{if(!ok)throw new Failure(403,'action_refused')}
const encoded=value=>Buffer.from(JSON.stringify(value))
const now=()=>Math.floor(Date.now()/1000)
const outcomes=new Set(['completed','pending','declined','not_found'])
const allowedFields=['Email','Phone','UPI','Name','Transaction']

export function configureActions(a,purposes,reserve){
 requirePolicy(only(a,['keyEnv','approvalKeyEnv','ttl','planner','rules'])&&
  ['local','provider'].includes(a.planner)&&integer(a.ttl,600)&&Array.isArray(a.rules)&&integer(a.rules.length,64))
 const key=reserve(a.keyEnv)
 requirePolicy(/^[a-f0-9]{64}$/.test(key))
 const seen=new Set()
 for(const rule of a.rules){
  requirePolicy(only(rule,['role','purpose','tool','fields','maxAmountMinor','currency','allowName'])&&
   label(rule.role)&&purposes.includes(rule.purpose)&&label(rule.tool)&&record(rule.fields))
  if('allowName' in rule)requirePolicy(typeof rule.allowName==='boolean')
  const id=JSON.stringify([rule.role,rule.purpose,rule.tool])
  requirePolicy(!seen.has(id)&&Object.keys(rule.fields).length<=8)
  seen.add(id)
  for(const [k,type] of Object.entries(rule.fields))requirePolicy(label(k)&&allowedFields.includes(type))
  if('maxAmountMinor' in rule||'currency' in rule){
   requirePolicy(integer(rule.maxAmountMinor,1_000_000_000)&&typeof rule.currency==='string'&&/^[A-Z]{3}$/.test(rule.currency))
  }
 }
 return {key:Buffer.from(key,'hex'),approvalKey:reserve(a.approvalKeyEnv),
  ttl:a.ttl,planner:a.planner,rules:structuredClone(a.rules)}
}

// A fixed factory chooses a trusted, already connected MCP client for this account.
// A tool never receives the grant, session, source prompt or unrelated bindings.
export function mcpAction(clientFor,name){
 if(typeof clientFor!=='function'||!label(name))throw Error('Invalid MCP binding')
 return async({identity,args,amountMinor,currency,idempotencyKey,signal})=>{
  const client=await clientFor(identity,signal)
  signal.throwIfAborted()
  const result=await client.callTool({name,arguments:{...args,idempotencyKey,
   ...(amountMinor===undefined?{}:{amountMinor,currency})}},undefined,{signal})
  if(result?.isError||!outcomes.has(result?.structuredContent?.status))throw Error('Invalid tool result')
  return result.structuredContent.status
 }
}

function seal(key,scope,value){
 const iv=randomBytes(12)
 const cipher=createCipheriv('aes-256-gcm',key,iv)
 cipher.setAAD(encoded(scope))
 const ciphertext=Buffer.concat([cipher.update(encoded(value)),cipher.final()])
 return {iv,ciphertext,tag:cipher.getAuthTag()}
}
function open(key,scope,item){
 try{
  const decipher=createDecipheriv('aes-256-gcm',key,item.iv)
  decipher.setAAD(encoded(scope))
  decipher.setAuthTag(item.tag)
  return JSON.parse(Buffer.concat([decipher.update(item.ciphertext),decipher.final()]))
 }catch{throw new Failure(403,'action_refused')}
}

async function boundedCall(fn,signal,error){
 let abort
 try{
  signal.throwIfAborted()
  const untilAbort=new Promise((_,reject)=>{
   abort=()=>reject(Error())
   signal.addEventListener('abort',abort,{once:true})
  })
  return await Promise.race([fn(),untilAbort])
 }catch{throw new Failure(signal.aborted?504:502,error)}
 finally{if(abort)signal.removeEventListener('abort',abort)}
}

export function createActions({tools={},plan,authorizeAction}){
 const handlers=new Map(Object.entries(tools))
 const pending=new Map()
 let paused=false
 function expire(){
  for(const [id,item] of pending)if(item.exp<=now())pending.delete(id)
 }
 const cleanup=setInterval(expire,5000)
 cleanup.unref()
 async function handle({body,client,grant,operation,event,signal,scan,provider,valid}){
  const policy=client.actions
  const proposing=operation==='propose'
  const common=['subject','session','role']
  permit(policy&&grant&&only(body,[...common,...(proposing?['text','tools','amountMinor','currency','discloseName']:['id','decision'])]))
  const {subject,session,role}=body
  permit(opaque(subject)&&opaque(session)&&label(role))
  const identity=Object.freeze({client:client.id,subject,session,role,purpose:grant.purpose})
  const scope=[client.id,subject,session,role,grant.purpose,event.policyVersion]
  const rules=policy.rules.filter(r=>r.role===role&&r.purpose===grant.purpose)
  const check=()=>permit(!paused&&!signal.aborted&&valid()&&grant.exp>now())
  check()
  expire()
  if(typeof authorizeAction!=='function')throw new Failure(503,'actions_unavailable')
  if(proposing){
   // Only the signed backend can choose which tools are offered for this request.
   permit(Array.isArray(body.tools)&&integer(body.tools.length,8)&&new Set(body.tools).size===body.tools.length)
   const offered=rules.filter(r=>body.tools.includes(r.tool))
   permit(offered.length===body.tools.length)
   for(const r of offered){
    if(typeof handlers.get(r.tool)!=='function')throw new Failure(503,'actions_unavailable')
    if(r.currency)permit(body.currency===r.currency&&integer(body.amountMinor,r.maxAmountMinor))
    else permit(!('amountMinor' in body)&&!('currency' in body))
   }
   permit(typeof body.text==='string'&&!body.text.normalize('NFKC').includes('['))
   const {safe,bindings}=await scan(body.text)
   check()
   const available=offered.map(({tool,fields})=>({tool,fields}))
   let text=safe[0].content
   const disclosure=body.discloseName
   if(disclosure!==undefined){
    // Explicit backend choice only. A model cannot ask to unmask arbitrary data.
    const name=bindings.find(b=>b.type==='Name'&&b.value===disclosure)
    permit(name&&offered.every(r=>r.allowName===true)&&/^[\p{L}\p{M} .’'-]{2,96}$/u.test(disclosure))
    text=text.split(name.label).join(disclosure)
    event.disclosed='Name'
   }
   permit(await boundedCall(()=>authorizeAction({identity,stage:'plan',signal,
    review:{tools:[...body.tools],planner:policy.planner,discloseName:disclosure}}),signal,'authorization_failed')===true)
   check()
   const input={text,tools:available}
   let proposal
   if(policy.planner==='local'){
    if(typeof plan!=='function')throw new Failure(503,'planner_unavailable')
    proposal=await boundedCall(()=>plan(input,signal),signal,'planner_failed')
   }else{
    const reply=await provider(input)
    try{proposal=JSON.parse(reply)}catch{throw new Failure(502,'invalid_proposal')}
   }
   check()
   permit(only(proposal,['tool','args'])&&record(proposal.args))
   const rule=offered.find(r=>r.tool===proposal.tool)
   permit(rule&&Object.keys(proposal.args).length===Object.keys(rule.fields).length)
   const args={}
   for(const [field,type] of Object.entries(rule.fields)){
    const ref=bindings.find(b=>b.label===proposal.args[field]&&b.type===type)
    permit(ref&&ref.value.length<=256&&!/[\p{Cc}\p{Cf}]/u.test(ref.value))
    args[field]=ref.value
   }
   const review={tool:rule.tool,args,...(rule.currency?{amountMinor:body.amountMinor,currency:body.currency}:{})}
   const id=randomUUID(),exp=now()+policy.ttl
   event.tool=rule.tool
   event.actionId=id
   permit(await boundedCall(()=>authorizeAction({identity,stage:'propose',review:structuredClone(review),signal}),signal,'authorization_failed')===true)
   check()
   permit(exp>now())
   if(pending.size>=512)throw new Failure(503,'approval_capacity')
   pending.set(id,{exp,...seal(policy.key,[...scope,id,exp],review)})
   event.actionOutcome='proposed'
   // Trusted backend only. This preview contains the exact values for the human.
   return {status:'approval_required',id,expiresAt:exp,review}
  }
  permit(typeof body.id==='string'&&['approve','reject'].includes(body.decision))
  const item=pending.get(body.id)
  permit(item&&item.exp>now())
  const review=open(policy.key,[...scope,body.id,item.exp],item)
  permit(rules.some(r=>r.tool===review.tool))
  // Consume synchronously before any await. Uncertain executions never retry here.
  pending.delete(body.id)
  event.actionId=body.id
  event.tool=review.tool
  if(body.decision==='reject'){
   event.actionOutcome='rejected'
   return {status:'rejected'}
  }
  permit(await boundedCall(()=>authorizeAction({identity,stage:'execute',review:structuredClone(review),signal}),signal,'authorization_failed')===true)
  check()
  permit(item.exp>now())
  event.actionOutcome='unknown'
  const status=await boundedCall(()=>handlers.get(review.tool)({...review,identity,
   idempotencyKey:body.id,signal}),signal,'execution_unknown')
  if(!outcomes.has(status))throw new Failure(502,'execution_unknown')
  event.actionOutcome=status
  if(!valid()||signal.aborted||now()>=grant.exp)throw new Failure(503,'execution_unknown')
  return {status}
 }
 return {handle,clear:()=>pending.clear(),close(){paused=true;pending.clear();clearInterval(cleanup)},
  pause(value){paused=value;pending.clear()},summary(){expire();return {paused,pending:pending.size}}}
}

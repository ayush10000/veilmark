// SPDX-License-Identifier: Apache-2.0
import {createActions} from './actions.mjs'
import {upstream,nativeReply} from './providers.mjs'
import {openSession,paymentStatus} from './session.mjs'
import {metrics} from './metrics.mjs'
import {authorize,chainAudit} from './controls.mjs'
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {parseStream,encodeStream} from './stream.mjs'
import {sharedQuota} from './quota.mjs'
import {configure,only,bounded} from './config.mjs'
import {createPool,Failure} from './pool.mjs'

const requireOr=(ok,status,code)=>{if(!ok)throw new Failure(status,code)}
const validText=s=>typeof s==='string'&&s.length<=50000&&s.trim().length>0&&
 !/[\x00-\x08\x0b\x0c\x0e-\x1f\p{Cs}]/u.test(s)
const jsonMime=s=>/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(s||'')
const decode=b=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b))
async function incoming(req,limit){
 requireOr(req.headersDistinct['content-type']?.length===1&&jsonMime(req.headers['content-type'])&&!Object.hasOwn(req.headers,'content-encoding'),415,'expected_json')
 const len=Number(req.headers['content-length'])
 requireOr(!Number.isFinite(len)||len<=limit,413,'request_too_large')
 const chunks=[]
 let size=0
 try{
  for await(const b of req.iterator({destroyOnReturn:false})){
   size+=b.length
   requireOr(size<=limit,413,'request_too_large')
   chunks.push(b)
  }
  const raw=Buffer.concat(chunks)
  return {body:decode(raw),raw}
 }catch(e){if(e instanceof Failure)throw e;throw new Failure(400,'invalid_json')}
}

function validate(body,cfg,client){
 const valid=ok=>requireOr(ok,400,'unsupported_request')
 valid(only(body,['model','messages','stream','temperature','max_completion_tokens']))
 valid(body.model===cfg.model&&(!Object.hasOwn(body,'stream')||typeof body.stream==='boolean'))
 valid(Array.isArray(body.messages)&&bounded(body.messages.length,1,32))
 let units=0,parts=0
 for(const m of body.messages){
  valid(only(m,['role','content'])&&client.roles.includes(m.role))
  if(Array.isArray(m.content)){
   parts+=m.content.length
   valid(m.content.length>0&&parts<=64)
   for(const p of m.content){
    valid(only(p,['type','text'])&&p.type==='text'&&typeof p.text==='string'&&p.text.length>0)
   }
   m.parts=m.content.map(p=>p.text)
   m.content=m.parts.join('')
  }
  requireOr(typeof m.content!=='string'||m.content.length<=50000,413,'request_too_large')
  valid(validText(m.content))
  units+=m.content.length+1
 }
 requireOr(units<=50000,413,'request_too_large')
 const max=Object.hasOwn(body,'max_completion_tokens')?body.max_completion_tokens:client.maxTokens
 valid(bounded(max,1,client.maxTokens))
 const params={model:cfg.model,stream:body.stream===true,max_completion_tokens:max}
 if(Object.hasOwn(body,'temperature')){
  valid(Number.isFinite(body.temperature)&&body.temperature>=0&&body.temperature<=2)
  params.temperature=body.temperature
 }
 return params
}

async function complete(send,cfg,body,signal){
 const outgoing=upstream(cfg,body)
 let reply
 try{
  // Only the operator's HTTPS URL and provider key can be used.
  reply=await send(cfg.url,{method:'POST',redirect:'error',signal,
   headers:outgoing.headers,body:JSON.stringify(outgoing.body)})
  const mime=reply.headers.get('content-type')
  if(!reply.ok||!reply.body||!(body.stream?/^text\/event-stream(?:\s*;\s*charset=utf-8)?$/i.test(mime):jsonMime(mime)))throw Error()
  let bytes=0
  const chunks=[]
  for await(const part of reply.body){
   bytes+=part.length
   if(bytes>262144)throw Error()
   chunks.push(part)
  }
  if(body.stream){
   const result=parseStream(Buffer.concat(chunks))
   if(!validText(result.content))throw Error()
   return result
  }
  const data=decode(Buffer.concat(chunks))
  if(cfg.kind!=='openai'){
   const content=nativeReply(cfg.kind,data)
   if(!validText(content))throw Error()
   return {content,finish_reason:'stop'}
  }
  if(!Array.isArray(data.choices)||data.choices.length!==1)throw Error()
  const {message,finish_reason}=data.choices[0]
  if(finish_reason!=='stop'||message?.role!=='assistant'||!validText(message.content)||
     message.tool_calls||message.function_call||message.audio||message.refusal)throw Error()
  return {content:message.content,finish_reason}
 }catch{
  if(reply?.body&&!reply.body.locked)reply.body.cancel().catch(()=>{})
  throw new Failure(signal.aborted?504:502,signal.aborted?'provider_timeout':'provider_failed')
 }
}

export function createGateway(raw,{env=process.env,send=fetch,quotaSend=fetch,lookupPayment,tools,plan,authorizeAction,audit=e=>console.log(JSON.stringify(e))}={}){
 const cfg=configure(raw,env)
 const instance=randomUUID()
 const actions=createActions({tools,plan,authorizeAction})
 const stats=metrics()
 const sign=cfg.auditKey&&chainAudit(cfg.auditKey)
 const acquire=cfg.quota&&sharedQuota(cfg.quota,quotaSend)
 const pool=createPool(cfg.workers,2500)
 let active=0,closing=false,revision=0,probe,probeUntil=0
 async function ready(){
  // Share a bounded probe across concurrent readiness checks.
  if(!probe||performance.now()>probeUntil){
   probeUntil=performance.now()+5000
   probe=pool.inspect({messages:[{role:'user',content:'Email test@example.org.'}],ml:true,
    policy:{strict:true,terms:[],block:[]}}).then(r=>r.safe?.[0]?.content==='Email [EMAIL_1].',()=>false)
  }
  return probe
 }
 const server=createServer({requestTimeout:15000,headersTimeout:10000,connectionsCheckingInterval:1000,
  maxHeaderSize:8192,keepAliveTimeout:5000},async(req,res)=>{
  const id=randomUUID(),started=performance.now(),event={id,at:new Date().toISOString()}
  const controller=new AbortController()
  const policyVersion=revision
  let client,admitted=false,timer,lease
  res.on('close',()=>{if(!res.writableFinished)controller.abort()})
  const respond=(status,payload)=>{
   event.status=status
   if(!res.destroyed&&!res.headersSent){
    const stream=status===200&&event.stream
    res.writeHead(status,{'content-type':stream?'text/event-stream; charset=utf-8':'application/json','cache-control':'no-store','x-request-id':id,
      'x-content-type-options':'nosniff',...(!req.complete?{connection:'close'}:{})})
    res.end(stream?encodeStream(payload):JSON.stringify(payload))
   }
  }
  try{
   requireOr(!closing,503,'closing')
   if(req.method==='GET'&&req.url==='/healthz')return respond(200,{status:'up'})
   if(req.method==='GET'&&req.url==='/readyz'){
    requireOr(await ready()&&!closing,503,'not_ready')
    return respond(200,{status:'ready'})
   }
   if(req.method==='GET'&&req.url==='/metrics'&&cfg.metricsEnabled){
    requireOr(req.headersDistinct.authorization?.length===1&&!Object.hasOwn(req.headers,'origin')&&
      cfg.canScrape(req.headers.authorization),401,'unauthorized')
    res.writeHead(200,{'content-type':'text/plain; version=0.0.4; charset=utf-8','cache-control':'no-store'})
    res.end(stats.render(active,actions.summary()))
    return
   }
   const governance=req.url==='/v1/governance'
   const action=req.url==='/v1/actions/propose'?'propose':req.url==='/v1/actions/decide'?'decide':null
   const evaluate=req.url==='/v1/evaluate'
   const assistant=req.url==='/v1/assistant'
   const local=req.url==='/v1/inspect'
   requireOr(req.method==='POST'&&(governance||action||local||assistant||evaluate||req.url==='/v1/chat/completions'),404,'unknown_route')
   requireOr(req.headersDistinct.authorization?.length===1&&!Object.hasOwn(req.headers,'origin'),401,'unauthorized')
   client=cfg.authenticate(req.headers.authorization)
   requireOr(client,401,'unauthorized')
   event.client=client.id
   event.policyVersion=policyVersion
   event.ml=client.ml
   const now=performance.now()
   if(!client.start||now-client.start>=60000){client.start=now;client.used=0}
   if(client.used>=client.rpm||client.active>=client.concurrency){
    res.setHeader('retry-after',client.used>=client.rpm?Math.max(1,Math.ceil((60000-now+client.start)/1000)):1)
    throw new Failure(429,'client_limit')
   }
   requireOr(active<cfg.maxConcurrent,503,'gateway_busy')
   active++;client.active++;client.used++;admitted=true
   const {body,raw}=await incoming(req,client.maxInputBytes)
   if(local)requireOr(only(body,['source','text'])&&['rag','memory','document','tool','output'].includes(body.source)&&validText(body.text),400,'unsupported_request')
   if(assistant){
    requireOr(only(body,['subject','session','role','action','ticket','personalize','displayName','text'])&&
     (body.action==='last_payment'?!Object.hasOwn(body,'text'):validText(body.text)&&!body.text.includes('[')),400,'unsupported_request')
   }
   if(action==='propose')requireOr(validText(body?.text),400,'unsupported_request')
   const params=governance||action||local||assistant?{stream:false}:validate(body,cfg,client)
   const operation=governance?'governance':action||(evaluate?'evaluate':assistant?'assistant':local?body.source:'chat')
   const grant=authorize(client,operation,cfg,req.headersDistinct['x-veilmark-grant'],raw)
   if(grant)event.purpose=grant.purpose
   event.operation=operation
   event.region=cfg.region
   event.stream=!evaluate&&params.stream
   if(acquire){
    const attempt=await acquire(client,id,cfg.timeoutMs+15000,grant?.nonce)
    if(attempt.wait){
     res.setHeader('retry-after',attempt.wait)
     throw new Failure(429,'shared_limit')
    }
    lease=attempt
   }
   if(governance){
    requireOr(only(body,['command','instance','revision'])&&['status','pause','resume'].includes(body.command),400,'unsupported_request')
    requireOr(!client.disabled&&grant&&grant.exp>Math.floor(Date.now()/1000),403,'permission_denied')
    event.command=body.command
    if(body.command!=='status'){
     requireOr(body.instance===instance&&body.revision===revision,409,'stale_revision')
     server.pauseActions(body.command==='pause')
    }
    return respond(200,{instance,revision,...actions.summary()})
   }
   if(action){
    if(closing)throw new Failure(503,'closing')
    const signal=controller.signal
    timer=setTimeout(()=>controller.abort(),cfg.timeoutMs)
    const valid=()=>!closing&&!client.disabled&&revision===policyVersion&&!res.destroyed
    const inspect=async text=>{
     const result=await pool.inspect({messages:[{role:'user',content:text}],policy:client.policy,ml:true,bind:true})
     requireOr(!result.failed,503,'inspection_failed')
     requireOr(!result.denied,403,'input_blocked')
     event.input=result.counts
     return result
    }
    const provider=async input=>{
     const instruction='Choose one offered tool. Reply with JSON only, shaped as {"tool":"tool_name","args":{"field":"[TYPE_1]"}}. Use exactly the listed fields and reference tokens from this request. No literal values. If impossible return {}.'
     const messages=[{role:'system',content:instruction},{role:'user',content:JSON.stringify(input)}]
     const answer=await complete(send,cfg,{model:cfg.model,stream:false,max_completion_tokens:client.maxTokens,messages},signal)
     return answer.content
    }
    const result=await actions.handle({body,client,grant,operation,event,signal,scan:inspect,provider,valid})
    return respond(200,result)
   }
   if(evaluate){
    const result=await pool.inspect({messages:body.messages,policy:client.policy,ml:client.ml})
    requireOr(revision===policyVersion,503,'policy_changed')
    requireOr(!result.failed,503,'inspection_failed')
    requireOr(!client.disabled&&(!grant||grant.exp>Math.floor(Date.now()/1000)),403,'permission_denied')
    const counts=result.counts??{}
    event.evaluation=result.denied?'blocked':Object.keys(counts).length?'masked':'unchanged'
    return respond(200,{decision:event.evaluation,counts})
   }
   const session=assistant?openSession(client,grant,cfg,body):null
   if(session)event.action=body.action
   const scan=async(messages,stage,bind=false)=>{
    const result=await pool.inspect({messages,policy:client.policy,ml:client.ml,bind})
    requireOr(revision===policyVersion,503,'policy_changed')
    requireOr(!result.failed,503,'inspection_failed')
    requireOr(!result.denied,403,stage+'_blocked')
    if(bind){
     result.safe[0].content=session.relabel(result.safe[0].content,result.bindings)
     requireOr(result.safe[0].content.length<=50000,413,'request_too_large')
    }
    event[stage]=result.counts
    return result.safe
   }
   if(session?.displayName){
    const profile=await scan([{role:'user',content:'My name is '+session.displayName+'.'}],'profile')
    requireOr(profile[0].content==='My name is [NAME_1].',403,'profile_refused')
   }
   if(session&&body.action==='last_payment'){
    requireOr(revision===policyVersion,503,'policy_changed')
    session.check()
    timer=setTimeout(()=>controller.abort(),cfg.timeoutMs)
    const status=await paymentStatus(lookupPayment,{client:client.id,subject:body.subject,
     role:body.role,purpose:grant.purpose},controller.signal)
    const [reply]=await scan([{role:'assistant',content:status}],'output')
    return respond(200,session.finish(reply.content))
   }
   if(session){
    requireOr(client.roles.includes('user'),403,'permission_denied')
    Object.assign(params,{model:cfg.model,max_completion_tokens:client.maxTokens})
   }
   const messages=await scan(local||assistant?[{role:'user',content:body.text}]:body.messages,'input',assistant)
   if(session?.displayName)requireOr(!messages[0].content.toLowerCase().includes(session.displayName.toLowerCase()),403,'input_blocked')
   requireOr(revision===policyVersion,503,'policy_changed')
   session?.check()
   requireOr(!client.disabled&&(!grant||grant.exp>Math.floor(Date.now()/1000)),403,'permission_denied')
   if(local)return respond(200,{text:messages[0].content,counts:event.input,
    decision:Object.keys(event.input).length?'masked':'unchanged'})
   requireOr(!controller.signal.aborted&&!res.destroyed,499,'disconnected')
   timer=setTimeout(()=>controller.abort(),cfg.timeoutMs)
   const answer=await complete(send,cfg,{...params,messages},controller.signal)
   clearTimeout(timer)
   const [message]=await scan([{role:'assistant',content:answer.content}],'output')
   requireOr(!client.disabled,403,'permission_denied')
   if(session)return respond(200,session.finish(message.content))
   respond(200,{id:'chatcmpl-'+id,object:'chat.completion',created:Math.floor(Date.now()/1000),
    model:cfg.model,choices:[{index:0,message,finish_reason:answer.finish_reason}]})
  }catch(err){
   const known=err instanceof Failure
   event.code=known?err.message:'internal_error'
   respond(known?err.status:503,{error:{message:event.code,type:'gateway_error',code:event.code}})
  }finally{
   clearTimeout(timer)
   if(admitted){client.active--;active--}
   if(lease)try{await lease.release()}catch{event.releaseFailed=true}
   event.durationMs=Math.round(performance.now()-started)
   if(req.url!=='/metrics'||event.status){
    if(!['/healthz','/readyz'].includes(req.url))stats.observe(event)
    try{Promise.resolve(audit(sign?sign(event):event)).catch(()=>{})}catch{/* Never include payloads in diagnostic errors. */}
   }
  }
 })
 server.maxConnections=256
 server.setTimeout(15000+cfg.timeoutMs,s=>s.destroy())
 server.on('close',()=>{actions.close();pool.close()})
 server.actionStatus=actions.summary
 server.pauseActions=value=>{
  if(typeof value!=='boolean')throw Error('Expected boolean')
  actions.pause(value)
  revision++
 }
 server.applyPolicy=changes=>{cfg.applyPolicy(changes);actions.clear();return ++revision}
 server.revokeClient=cfg.revoke
 server.shutdown=()=>{closing=true;server.close()}
 return server
}

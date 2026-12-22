// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import {request} from 'node:http'
import {randomUUID,randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createGateway} from '../proxy/server.mjs'

const token=()=>randomBytes(32).toString('hex')
const env={REDIS:token(),PROVIDER:token(),ONE:token(),TWO:token()}
const cfg={provider:{url:'https://model.invalid/v1/chat/completions',model:'support-v1',keyEnv:'PROVIDER'},
 clients:[{id:'one',keyEnv:'ONE',block:['PAN','Card'],terms:['Project Mango']},{id:'two',keyEnv:'TWO'}]}
const user=content=>({role:'user',content})
const body=(s='Hello')=>({model:'support-v1',messages:[user(s)]})
const reply=(content='Contact response@example.org')=>Response.json({
 id:'DONT_ECHO',choices:[{message:{role:'assistant',content,metadata:'DONT_ECHO'},finish_reason:'stop'}]
})
async function setup(t,handler=()=>reply(),config=cfg,quotaSend=undefined){
 const audit=[],calls=[]
 const server=createGateway(config,{env,quotaSend,audit:e=>audit.push(e),send:(url,opts)=>{
  calls.push({url,headers:opts.headers,data:JSON.parse(opts.body),redirect:opts.redirect})
  return handler(opts)
 }})
 const path=process.platform==='win32'?null:join(tmpdir(),'vm-'+randomUUID()+'.sock')
 const socketPath=path||'\\\\.\\pipe\\vm-'+randomUUID()
 server.listen(socketPath)
 await once(server,'listening')
 t.after(async()=>{const closed=once(server,'close');server.shutdown();await closed})
 const post=(payload,key=env.ONE,headers={},route='/v1/chat/completions')=>new Promise((resolve,reject)=>{
  const req=request({socketPath,method:'POST',path:route,agent:false,headers:{
   authorization:'Bearer '+key,'content-type':'application/json','x-debug':'DO_NOT_FORWARD',...headers
  }},res=>{
   let s='';res.setEncoding('utf8')
   res.on('data',chunk=>s+=chunk)
   res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,json:res.headers['content-type'].startsWith('text/event-stream')?s:JSON.parse(s)}))
  })
  req.on('error',reject)
  req.setTimeout(8000,()=>req.destroy(Error('test timeout')))
  req.end(typeof payload==='string'||Buffer.isBuffer(payload)?payload:JSON.stringify(payload))
 })
 return {post,audit,calls}
}

test('startup refuses unsafe settings and repeated credentials',()=>{
 for(const c of [
  {...cfg,provider:{...cfg.provider,url:'http://example.org/chat/completions'}},
  {...cfg,clients:[cfg.clients[0],cfg.clients[0]]},
  {...cfg,clients:[{...cfg.clients[0],keyEnv:'PROVIDER'}]},
  {...cfg,clients:[{...cfg.clients[0],block:['invalid']}]},
  {...cfg,clients:[{...cfg.clients[0],roles:['other']}]},
  {...cfg,clients:[{...cfg.clients[0],roles:[]}]},
  {...cfg,clients:[{...cfg.clients[0],id:'a'.repeat(32)},cfg.clients[1]],sharedQuota:{url:'http://invalid',namespace:'a',keyEnv:'REDIS'}},
  {...cfg,workers:0},{...cfg,extra:true}
 ])assert.throws(()=>createGateway(c,{env}))
 assert.throws(()=>createGateway({...cfg,clients:[{...cfg.clients[0],id:'a'.repeat(32)},cfg.clients[1]]},{env:{...env,TWO:'a'.repeat(32)}}))
})
test('checks history, stable tokens and output, separates keys and drops metadata',async t=>{
 const {post,calls,audit}=await setup(t)
 const q=body()
 q.messages=[{role:'system',content:'Summarize Project Mango.'},user('Email a@example.com.'),
  {role:'assistant',content:'Contact b@example.com.'},user('Email a@example.com. Phone +91 98765 43210.')]
 const r=await post(q)
 assert.equal(r.status,200)
 assert.equal(r.json.choices[0].message.content,'Contact [EMAIL_1]')
 assert.equal(calls.length,1)
 const c=calls[0]
 assert.deepEqual(c.data.messages.map(m=>m.content),['Summarize [CUSTOM_1].','Email [EMAIL_1].','Contact [EMAIL_2].','Email [EMAIL_1]. Phone [PHONE_1].'])
 assert.equal(c.headers.Authorization,'Bearer '+env.PROVIDER)
 assert.equal(c.url,cfg.provider.url)
 assert.equal(c.redirect,'error')
 assert.ok(!JSON.stringify(c).includes(env.ONE))
 assert.ok(!JSON.stringify(c).includes('DO_NOT_FORWARD'))
 assert.ok(!JSON.stringify(r).includes('DONT_ECHO'))
 assert.equal(audit[0].id,r.headers['x-request-id'])
 for(const value of [...Object.values(env),'example.com','Mango','98765','response@example'])assert.ok(!JSON.stringify(audit).includes(value))
})
test('permissions, UTF-8, body size, model and unsupported fields fail before dispatch',async t=>{
 const {post,calls}=await setup(t)
 assert.equal((await post(body(),'wrong')).status,401)
 assert.equal((await post(body(),env.ONE,{origin:'https://app.invalid'})).status,401)
 assert.equal((await post(body(),env.ONE,{'content-type':'text/plain'})).status,415)
 assert.equal((await post(body(),env.ONE,{},'/v1/chat/completions?extra=1')).status,404)
 for(const payload of ['{',Buffer.from([255]),body(''),body('\ud800'),{...body(),model:'other'},
   {...body(),messages:[user([{type:'image_url',text:'unsupported'}])]}, {...body(),stream:"yes"},
   {...body(),tools:[]},{...body(),messages:[{...user('x'),name:'hidden'}]},
   {...body(),temperature:5},{...body(),max_completion_tokens:513}
 ])assert.equal((await post(payload)).status,400)
 assert.equal((await post(body('x'.repeat(50001)))).status,413)
 assert.equal((await post(body('x'.repeat(140000)))).status,413)
 assert.equal(calls.length,0)
})
test('deny credentials, blocked categories and split identifiers',async t=>{
 const {post,calls}=await setup(t)
 for(const s of ['OTP: 123456','ABCDE1234F','4111 1111 1111 1111','ओटीपी १२३४५६','Authorization: Bearer synthetic']){
  assert.equal((await post(body(s))).status,403)
 }
 for(const parts of [['ABCD','E1234F'],['98765','43210'],['Project','Mango'],['OT','P 123456']]){
  assert.equal((await post({...body(),messages:parts.map(user)})).status,403)
 }
 assert.equal(calls.length,0)
 assert.equal((await post(body('ABCDE1234F'),env.TWO)).status,200)
 assert.equal(calls[0].data.messages[0].content,'[PAN_1]')
})
test('provider failures and unsafe replies never reach clients',async t=>{
 const fns=[()=>reply('Your OTP is 123456'),()=>reply('ABCDE1234F'),
  ()=>new Response('PRIVATE',{status:429}),()=>Response.json({choices:[]}),
  ()=>reply('x'.repeat(270000)),()=>{throw Error('PRIVATE')},
  ()=>Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'ok',tool_calls:[{}]}}]})]
 const {post,audit}=await setup(t,()=>fns.shift()())
 for(const expected of [403,403,502,502,502,502,502]){
  const r=await post(body())
  assert.equal(r.status,expected)
  assert.doesNotMatch(JSON.stringify([r,audit]),/PRIVATE|123456|ABCDE1234F/)
 }
})
test('deadline cancels the provider and returns a generic error',async t=>{
 const {post}=await setup(t,({signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout')))),{...cfg,timeoutMs:100})
 assert.equal((await post(body())).status,504)
})
test('per-client concurrency, rate and isolation',async t=>{
 let release,ready
 const reserved=new Promise(r=>{ready=r})
 const first=new Promise(r=>{release=r})
 let hit=0
 const {post,calls}=await setup(t,async()=>{if(!hit++){ready();await first}return reply()},
 {...cfg,clients:[{...cfg.clients[0],rpm:1,concurrency:1},cfg.clients[1]]})
 const pending=post(body())
 await reserved
 try{
  assert.equal((await post(body())).status,429)
  assert.equal((await post(body(),env.TWO)).status,200)
 }finally{release()}
 assert.equal((await pending).status,200)
 assert.equal((await post(body())).status,429)
 assert.equal(calls.length,2)
})

test('SSE holds every byte until split identifiers and late secrets have been inspected',async t=>{
 const event=(content,finish_reason=null)=>'data: '+JSON.stringify({choices:[{index:0,delta:{content},finish_reason}]})+'\n\n'
 const stream=(a,b)=>new Response(new ReadableStream({start(c){
  for(const byte of Buffer.from(event(a)+event(b,'stop')+'data: [DONE]\n\n'))c.enqueue(Uint8Array.of(byte))
  c.close()
 }}),{headers:{'content-type':'text/event-stream'}})
 const responses=[stream('₹ mail foo@','example.org'),stream('private prefix OT','P 123456'),stream('PAN ABCD','E1234F')]
 const {post,calls}=await setup(t,()=>responses.shift())
 const q={...body('Email test@sample.org'),stream:true}
 const r=await post(q)
 assert.equal(r.status,200)
 assert.match(r.json,/EMAIL_1/)
 assert.doesNotMatch(r.json,/foo|example.org/)
 assert.equal(calls[0].data.messages[0].content,'Email [EMAIL_1]')
 for(let i=0;i<2;i++){
  const bad=await post(q)
  assert.equal(bad.status,403)
  assert.doesNotMatch(JSON.stringify(bad),/private prefix|123456|ABCDE/)
 }
})
test('quota service sees only aliases and lease metadata, no model data',async t=>{
 const values=[1,0,1,null],commands=[]
 const send=async(_,opts)=>{
  commands.push(JSON.parse(opts.body))
  return Response.json({result:values.shift()})
 }
 const {post,calls}=await setup(t,()=>reply(),{...cfg,sharedQuota:{url:'https://redis.invalid',keyEnv:'REDIS',namespace:'test'}},send)
 for(const status of [429,200,503])assert.equal((await post(body('sensitive fixture'))).status,status)
 assert.equal(calls.length,1)
 assert.deepEqual(commands.map(c=>c[0]),['EVAL','EVAL','ZREM','EVAL'])
 assert.doesNotMatch(JSON.stringify(commands),/sensitive fixture/)
})

test('role restrictions, duplicate MIME and blank origin fail before provider access',async t=>{
 const settings={...cfg,clients:[{...cfg.clients[0],roles:['user']}]}
 const {post,calls}=await setup(t,undefined,settings)
 for(const role of ['system','developer','assistant']){
  assert.equal((await post({...body(),messages:[{role,content:'Hello'}]})).status,400)
 }
 assert.equal((await post(body(),env.ONE,{origin:''})).status,401)
 assert.equal((await post(body(),env.ONE,{'content-type':['application/json','text/plain']})).status,415)
 assert.equal(calls.length,0)
 assert.equal((await post(body())).status,200)
})

test('text parts are inspected together and separately, then flattened without extra fields',async t=>{
 const {post,calls}=await setup(t)
 const part=text=>({type:'text',text})
 const payload=(...p)=>body(p.map(part))
 assert.equal((await post(payload('Contact foo@','example.org'))).status,200)
 assert.deepEqual(calls[0].data.messages,[user('Contact [EMAIL_1]')])
 for(const q of [payload('OT','P: 123456'),payload('test','ABCDE1234F'),payload('A','BCDE1234F')])
  assert.equal((await post(q)).status,403)
 for(const q of [body([]),body([part('valid'),{type:'image_url',image_url:{url:'file'}}]),
   body([{...part('hi'),attachment:'extra'}]),body(Array(65).fill(part('x')))])
  assert.equal((await post(q)).status,400)
 assert.equal(calls.length,1)
})
test('withhold token-limited replies that may end mid-identifier',async t=>{
 const {post}=await setup(t,()=>Response.json({choices:[{message:{role:'assistant',content:'Partial: foo@'},finish_reason:'length'}]}))
 const r=await post(body())
 assert.equal(r.status,502)
 assert.doesNotMatch(JSON.stringify(r),/Partial|foo@/)
})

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
const env={PROVIDER:token(),ONE:token(),TWO:token()}
const cfg={provider:{url:'https://model.invalid/v1/chat/completions',model:'support-v1',keyEnv:'PROVIDER'},
 clients:[{id:'one',keyEnv:'ONE',block:['PAN','Card'],terms:['Project Mango']},{id:'two',keyEnv:'TWO'}]}
const user=content=>({role:'user',content})
const body=(s='Hello')=>({model:'support-v1',messages:[user(s)]})
const reply=(content='Contact response@example.org')=>Response.json({
 id:'DONT_ECHO',choices:[{message:{role:'assistant',content,metadata:'DONT_ECHO'},finish_reason:'stop'}]
})
async function setup(t,handler=()=>reply(),config=cfg){
 const audit=[],calls=[]
 const server=createGateway(config,{env,audit:e=>audit.push(e),send:(url,opts)=>{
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
   res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,json:JSON.parse(s)}))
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
  {...cfg,workers:0},{...cfg,extra:true}
 ])assert.throws(()=>createGateway(c,{env}))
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
   {...body(),messages:[user([{type:'text',text:'unsupported'}])]}, {...body(),stream:true},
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

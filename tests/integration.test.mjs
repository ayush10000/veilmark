// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {checkProvider} from '../examples/check-provider.mjs'
import {createGateway} from '../proxy/server.mjs'

const urls={
 anthropic:'https://api.anthropic.com/v1/messages',
 gemini:'https://generativelanguage.googleapis.com/v1beta/models/demo:generateContent'
}
const user=content=>({role:'user',content})
const body=content=>({model:'demo',messages:[user(content)]})
const chat='/v1/chat/completions'
const response=(kind,text)=>kind==='anthropic'?
 {type:'message',role:'assistant',stop_reason:'end_turn',content:[{type:'text',text}]}:
 {candidates:[{content:{role:'model',parts:[{text}]},finishReason:'STOP'}]}
async function fixture(t,kind='anthropic'){
 const env={MODEL:randomBytes(32).toString('hex'),CLIENT:randomBytes(32).toString('hex')}
 const cfg={provider:{kind,url:urls[kind],keyEnv:'MODEL',model:'demo'},
  clients:[{id:'app',keyEnv:'CLIENT',operations:['chat','evaluate'],block:['Card']}]}
 const calls=[],events=[],mock={data:response(kind,'Reply to reply@example.org.')}
 const server=createGateway(cfg,{env,audit:e=>events.push(e),send:async(url,options)=>{
  calls.push({url,headers:options.headers,body:JSON.parse(options.body)})
  mock.onSend?.()
  return Response.json(mock.data)
 }})
 const socketPath=process.platform==='win32'?'\\\\.\\pipe\\vm-'+randomUUID():join(tmpdir(),randomUUID()+'.sock')
 server.listen(socketPath)
 await once(server,'listening')
 t.after(()=>server.shutdown())
 const call=(data,path=chat)=>new Promise((resolve,reject)=>{
  const req=request({socketPath,path,agent:false,method:data?'POST':'GET',
   headers:{authorization:'Bearer '+env.CLIENT,'content-type':'application/json'}},res=>{
   let raw=''
   res.on('data',c=>raw+=c)
   res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(raw)}))
  })
  req.on('error',reject)
  req.end(JSON.stringify(data))
 })
 return {socketPath,calls,events,server,call,cfg,env,mock}
}

for(const kind of Object.keys(urls))test(kind+' only receives masked turns and returns inspected text',async t=>{
 const {call,calls,mock,env,cfg}=await fixture(t,kind)
 const data={model:'demo',messages:[{role:'system',content:'Support only.'},user('Email a@example.org.'),
  {role:'assistant',content:'OK.'},user('Please reply.')]}
 const reply=await call(data)
 assert.equal(reply.status,200)
 assert.equal(reply.data.choices[0].message.content,'Reply to [EMAIL_1].')
 const sent=calls[0]
 assert.equal(sent.url,urls[kind])
 assert.equal(sent.headers[kind==='gemini'?'x-goog-api-key':'x-api-key'],env.MODEL)
 assert.ok(!sent.headers.Authorization)
 assert.match(JSON.stringify(sent.body),/Support only/)
 assert.match(JSON.stringify(sent.body),/EMAIL_1/)
 assert.doesNotMatch(JSON.stringify(sent.body),/example.org/)
 assert.equal((await call({...data,stream:true})).status,400)
 assert.equal((await call(body('My OTP is 123456.'))).status,403)
 assert.equal(calls.length,1)
 mock.data=response(kind,'My OTP is 123456.')
 assert.equal((await call(data)).status,403)
 mock.data=response(kind,'partial')
 if(kind==='gemini')mock.data.candidates[0].content.parts.push({functionCall:{}})
 else mock.data.stop_reason='max_tokens'
 assert.equal((await call(data)).status,502)
 cfg.provider.url='https://other.invalid/v1/chat/completions'
 assert.throws(()=>createGateway(cfg,{env}))
})

for(const kind of Object.keys(urls))test(kind+' verification probes only supported response modes',async t=>{
 const {socketPath,calls,env}=await fixture(t,kind)
 await checkProvider({socketPath,kind,model:'demo',key:env.CLIENT})
 assert.equal(calls.length,1)
})

test('evaluation reports decisions without model calls or payloads, readiness exercises scanner',async t=>{
 const {call,events,calls}=await fixture(t)
 assert.equal((await call(undefined,'/readyz')).status,200)
 for(const [text,decision] of [['hello','unchanged'],['a@example.org','masked'],['OTP 123456','blocked']]){
  const res=await call({...body(text),stream:true},'/v1/evaluate')
  assert.equal(res.status,200)
  assert.equal(res.data.decision,decision)
  assert.deepEqual(Object.keys(res.data),['decision','counts'])
  assert.ok(!JSON.stringify([res.data,events]).includes(text))
 }
 assert.equal(calls.length,0)
})

test('atomic policy overlays retain base controls and suppress stale replies',async t=>{
 const {server,call,mock,calls}=await fixture(t)
 const email=body('Email test@example.org.')
 assert.equal(server.applyPolicy([{id:'app',block:['Email']}]),1)
 assert.throws(()=>server.applyPolicy([{id:'app',terms:['orchid']},{id:'unknown'}]))
 assert.equal((await call(email)).status,403)
 server.applyPolicy([])
 assert.equal((await call(body('Card 4242 4242 4242 4242'))).status,403)
 assert.equal(calls.length,0)
 mock.onSend=()=>server.applyPolicy([{id:'app',terms:['orchid']}])
 assert.equal((await call(email)).data.error.code,'policy_changed')
 delete mock.onSend
 assert.equal((await call(body('orchid'))).status,200)
 assert.equal(calls.at(-1).body.messages[0].content,'[CUSTOM_1]')
})

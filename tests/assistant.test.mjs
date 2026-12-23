// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {sandbox,config} from '../examples/assistant.mjs'
import {createGateway} from '../proxy/server.mjs'
import {openSession,paymentStatus} from '../proxy/session.mjs'

async function setup(t){
 const sent=[],events=[],reads=[]
 const app=await sandbox({
  audit:e=>events.push(e),
  send:async(_,opts)=>{
   sent.push(JSON.parse(opts.body))
   return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Hi [NAME_1]. Email help@example.org.'}}]})
  },
  lookupPayment:async info=>{reads.push(info);return 'pending'}
 })
 t.after(()=>app.server.shutdown())
 const data={...app.identity,displayName:'Aarav Mehta',action:'chat',text:'My name is Aarav Mehta. Email a@example.org. Call 9876543210.'}
 return {...app,data,events,sent,reads}
}

test('personalization stays local, stable labels, account read never calls model',async t=>{
 const {call,identity,data,sent,reads,events}=await setup(t)
 const first=await call(data)
 assert.equal(first.status,200)
 assert.equal(first.data.greeting,'Hi Aarav Mehta!')
 assert.equal(first.data.message,'Hi [NAME_1]. Email [EMAIL_1].')
 const {ticket,expiresAt}=first.data
 const next=await call({...identity,action:'chat',text:'Email b@example.org or a@example.org.',ticket})
 assert.equal(next.status,200)
 assert.equal(next.data.expiresAt,expiresAt)
 assert.equal(sent[1].messages[0].content,'Email [EMAIL_2] or [EMAIL_1].')
 const last=await call({...identity,ticket:next.data.ticket,action:'last_payment'})
 assert.equal(last.data.message,'Your latest payment is pending.')
 assert.equal(last.data.greeting,first.data.greeting)
 assert.equal(reads[0].subject,identity.subject)
 assert.deepEqual(Object.keys(reads[0]).sort(),['client','purpose','role','signal','subject'])
 assert.equal(sent.length,2)
 for(const raw of [identity.subject,identity.session,data.displayName,'9876543210','a@example.org',ticket]){
  assert.ok(!JSON.stringify([sent,events]).includes(raw))
 }
 const noName=await call({...identity,personalize:false,ticket,action:'last_payment'})
 assert.equal(noName.data.greeting,null)
 assert.equal((await call({...identity,ticket:noName.data.ticket,action:'last_payment'})).status,403)
})

test('invalid session, role, signed payload, replay and policy failures stop dispatch',async t=>{
 const {call,identity,data,issue,sent,reads,server}=await setup(t)
 const grant=issue(JSON.stringify(data))
 assert.equal((await call({...data,text:'Different'},{grant})).status,403)
 const {ticket}=(await call(data,{grant})).data
 assert.equal((await call(data,{grant})).status,403)
 const lookup={...identity,ticket,action:'last_payment'}
 for(const change of [{ticket:'x'},{ticket:(ticket[0]==='X'?'A':'X')+ticket.slice(1)},
  {subject:randomUUID()},{session:randomUUID()},{role:'admin'},{displayName:'Another Name'}]){
  assert.equal((await call({...lookup,...change})).status,403)
 }
 assert.equal((await call({...lookup,role:'guest',personalize:false},{purpose:'help'})).status,403)
 assert.equal((await call({...lookup,role:'guest',personalize:false,action:'chat',text:'hello'},{purpose:'help'})).status,403)
 assert.equal((await call({...lookup,action:'write'})).status,400)
 assert.equal((await call({...lookup,account:'other'})).status,400)
 assert.equal((await call({...data,text:'My OTP is 123456.'})).status,403)
 assert.equal((await call({...data,text:'Use [NAME_1]'})).status,400)
 server.revokeClient('support')
 assert.equal((await call(lookup)).status,401)
 assert.equal(sent.length,1)
 assert.equal(reads.length,0)
})

test('scrape requires a distinct secret and has no user data',async t=>{
 const {call,env,data}=await setup(t)
 await call(data)
 assert.equal((await call(null)).status,401)
 const metrics=await call(null,{key:env.METRICS})
 assert.equal(metrics.status,200)
 assert.match(metrics.data,/veilmark_requests_total\{outcome="ok"\} 1/)
 assert.match(metrics.data,/veilmark_duration_seconds_bucket/)
 assert.doesNotMatch(metrics.data,/Aarav|example.org|support|9876543210/)
 assert.throws(()=>createGateway(config,{env:{...env,VAULT:env.CLIENT}}))
 const copy=structuredClone(config)
 copy.clients[0].strict=false
 assert.throws(()=>createGateway(copy,{env}))
})

test('two replicas share encrypted state, but model replies cannot restore arbitrary values',async t=>{
 const {data,call,env,identity}=await setup(t)
 const {ticket}=(await call(data)).data
 const replica=await sandbox({env,send:async()=>Response.json({choices:[{finish_reason:'stop',message:{
  role:'assistant',content:'[NAME_1] [PHONE_1] [EMAIL_1]'}}]})})
 t.after(()=>replica.server.shutdown())
 const result=await replica.call({...identity,ticket,action:'chat',text:'Continue'},{
  key:env.CLIENT,grant:undefined
 })
 assert.equal(result.status,200)
 assert.equal(result.data.message,'[NAME_1] [PHONE_1] [EMAIL_1]')
 assert.equal(result.data.greeting,'Hi Aarav Mehta!')
})

test('expired tickets and invalid adapter responses fail closed',async t=>{
 const client={id:'client',assistant:{ttl:30,key:Buffer.alloc(32),roles:[{id:'user',purpose:'help',actions:['chat']}]}}
 const body={session:randomUUID(),subject:randomUUID(),role:'user',action:'chat',personalize:false}
 const grant={purpose:'help',exp:Math.floor(Date.now()/1000)+60}
 const cfg={region:'in',model:'demo'}
 const {ticket}=openSession(client,grant,cfg,body).finish('ok')
 const time=Date.now()
 t.mock.method(Date,'now',()=>time+31000)
 assert.throws(()=>openSession(client,grant,cfg,{...body,ticket}),/session_refused/)
 await assert.rejects(paymentStatus(async()=>({name:'private'}),{},new AbortController().signal),/lookup_failed/)
 await assert.rejects(paymentStatus(null,{},new AbortController().signal),/lookup_unavailable/)
})

test('signed support conversations mask names and addresses and withhold only actual OTP examples',async t=>{
 const {call,sent,identity}=await setup(t)
 const chat=text=>call({...identity,personalize:false,action:'chat',text})
 for(const [raw,expected] of [
  ['My name is J. D. Rao.','My name is [NAME_1].'],
  ['My name is Ana-Maria de la Cruz.','My name is [NAME_1].'],
  ['Send it to 12 Lake Road, Pune.','Send it to [ADDRESS_1].'],
  ['My OTP never arrived','My OTP never arrived'],
  ['I forgot my password and cannot log in.','I forgot my password and cannot log in.']
 ]){
  assert.equal((await chat(raw)).status,200)
  assert.equal(sent.at(-1).messages[0].content,expected)
 }
 assert.equal((await chat('OTP did not arrive. My OTP is 123456.')).status,403)
 assert.equal(sent.length,5)
})

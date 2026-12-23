// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {actionDemo,settings,refund} from '../examples/actions.mjs'
import {createGateway,verifyAudit,mcpAction} from '../proxy/gateway.mjs'

async function setup(t,options={},cfg=settings){
 const a=await actionDemo(options,cfg)
 t.after(()=>a.server.shutdown())
 return {...a,propose:(input=refund,o)=>a.call('propose',input,o),
  decide:(id,changes={},o)=>a.call('decide',{id,decision:'approve',...changes},o)}
}
test('model receives tokens, trusted reviewer sees exact values, only one approval wins',async t=>{
 const {propose,decide,executions,events,env,sent,identity,server}=await setup(t)
 const {data,status}=await propose()
 assert.equal(status,200)
 assert.deepEqual(data.review,{tool:'prepare_refund',args:{recipient:'demo@bank'},amountMinor:25000,currency:'INR'})
 assert.equal(server.actionStatus().pending,1)
 assert.equal(executions.length,0)
 assert.equal(sent[0].text,'Prepare a refund to [UPI_1]. Email [EMAIL_1].')
 for(const changes of [{subject:randomUUID()},{session:randomUUID()},{role:'admin'},{amountMinor:1},{decision:'other'}]){
  assert.equal((await decide(data.id,changes)).status,403)
 }
 assert.equal((await decide(data.id,{},{purpose:'support'})).status,403)
 assert.equal((await decide(data.id,{},{key:env.GRANT})).status,403)
 assert.equal(executions.length,0)
 const results=await Promise.all([decide(data.id),decide(data.id)])
 assert.deepEqual(results.map(r=>r.status).sort(),[200,403])
 assert.equal(executions.length,1)
 assert.equal(executions[0].idempotencyKey,data.id)
 assert.deepEqual(executions[0].args,{recipient:'demo@bank'})
 assert.equal(server.actionStatus().pending,0)
 assert.ok(verifyAudit(env.AUDIT,events,events.at(-1).tag))
 for(const raw of [identity.subject,identity.session,'demo@bank','demo@example.org']){
  assert.ok(!JSON.stringify([sent,events]).includes(raw))
 }
})
test('invalid requests, amounts and roles never reach a provider',async t=>{
 const {propose,sent,server,executions}=await setup(t)
 for(const changes of [{amountMinor:0},{amountMinor:50001},{amountMinor:0.5},{currency:'USD'},
  {tools:['other']},{tools:['send_receipt']},{role:'guest'},{text:'[UPI_1]'},{text:'My OTP is 123456'},
  {discloseName:'Someone Else'}])assert.equal((await propose({...refund,...changes})).status,403)
 assert.equal(sent.length,0)
 assert.equal(executions.length,0)
 assert.equal(server.actionStatus().pending,0)
})
test('reject, policy changes, pause and expiry invalidate approvals',async t=>{
 const config=structuredClone(settings)
 config.clients[0].actions.ttl=2
 const {server,propose,decide,executions}=await setup(t,{},config)
 const next=async()=>{const r=await propose();assert.equal(r.status,200);return r.data.id}
 let id=await next()
 assert.deepEqual((await decide(id,{decision:'reject'})).data,{status:'rejected'})
 assert.equal((await decide(id)).status,403)
 id=await next()
 server.applyPolicy([])
 assert.equal((await decide(id)).status,403)
 id=await next()
 server.pauseActions(true)
 assert.equal((await propose()).status,403)
 server.pauseActions(false)
 assert.equal((await decide(id)).status,403)
 id=await next()
 const time=Date.now()
 t.mock.method(Date,'now',()=>time+3000)
 assert.equal((await decide(id)).status,403)
 assert.equal(executions.length,0)
})
test('strict proposal schema refuses arbitrary fields, values, tool names and missing references',async t=>{
 const cfg=structuredClone(settings)
 cfg.clients[0].actions.planner='local'
 let proposal
 const {propose,sent}=await setup(t,{plan:()=>proposal},cfg)
 for(const invalid of [{tool:'prepare_refund',args:{recipient:'other@bank'}},
  {tool:'prepare_refund',args:{recipient:'[UPI_1]',amountMinor:1}},
  {tool:'prepare_refund',args:{recipient:'[EMAIL_1]'}},
  {tool:'prepare_refund',args:{recipient:'[UPI_2]'}},
  {tool:'other',args:{recipient:'[UPI_1]'}},null]){
  proposal=invalid
  assert.equal((await propose()).status,403)
 }
 assert.equal(sent.length,0)
})
test('only a permitted exact name may be disclosed and authorization is checked again',async t=>{
 const cfg=structuredClone(settings)
 cfg.clients[0].actions.rules[0].allowName=true
 const stages=[]
 const {propose,decide,executions,sent}=await setup(t,{authorizeAction:async({stage})=>{
  stages.push(stage);return stage!=='execute'
 }},cfg)
 const input={...refund,text:'My name is Aarav Mehta. '+refund.text,discloseName:'Aarav Mehta'}
 const {data}=await propose(input)
 assert.match(sent[0].text,/Aarav Mehta/)
 assert.ok(!sent[0].text.includes('demo@bank'))
 assert.equal((await decide(data.id)).status,403)
 assert.equal(executions.length,0)
 assert.deepEqual(stages,['plan','propose','execute'])
 assert.equal((await decide(data.id)).status,403)
})
test('MCP binding receives only selected fields and rejects free-form results',async t=>{
 const {propose,decide,executions}=await setup(t)
 const options={purpose:'support'}
 const r=await propose({text:'Send to demo@example.org or backup@example.org.',tools:['send_receipt']},options)
 assert.equal(r.status,200)
 const {id}=r.data
 assert.deepEqual((await decide(id,{},options)).data,{status:'pending'})
 assert.deepEqual(executions,[{name:'send_receipt',arguments:{recipient:'demo@example.org',idempotencyKey:id}}])
 const bad=mcpAction(async()=>({callTool:async()=>({content:[{text:'private'}]})}),'send_receipt')
 await assert.rejects(bad({args:{},signal:new AbortController().signal}),/Invalid tool result/)
})
test('unknown tool result is never echoed and cannot be retried by approving again',async t=>{
 const {propose,decide}=await setup(t,{tools:{prepare_refund:async()=>({name:'sensitive'})}})
 const {data}=await propose()
 const r=await decide(data.id)
 assert.equal(r.status,502)
 assert.equal(r.data.error.code,'execution_unknown')
 assert.equal((await decide(data.id)).status,403)
})
test('missing authorization hook prevents any dispatch',async t=>{
 const {propose,sent}=await setup(t,{authorizeAction:undefined})
 assert.equal((await propose()).status,503)
 assert.equal(sent.length,0)
})

test('a stalled executor yields an unknown outcome without a second attempt',async t=>{
 const cfg=structuredClone(settings)
 cfg.timeoutMs=1000
 const {propose,decide}=await setup(t,{tools:{prepare_refund:()=>new Promise(()=>{})}},cfg)
 const {data}=await propose()
 const reply=await decide(data.id)
 assert.equal(reply.status,504)
 assert.equal(reply.data.error.code,'execution_unknown')
 assert.equal((await decide(data.id)).status,403)
})
test('local planner never dispatches externally, client revocation stops approval',async t=>{
 const cfg=structuredClone(settings)
 cfg.clients[0].actions.planner='local'
 const {propose,decide,server,sent}=await setup(t,{plan:async input=>{
  assert.equal(input.text,'Prepare a refund to [UPI_1]. Email [EMAIL_1].')
  return {tool:'prepare_refund',args:{recipient:'[UPI_1]'}}
 }},cfg)
 const result=await propose()
 assert.equal(result.status,200)
 assert.equal(sent.length,0)
 server.revokeClient('support')
 assert.equal((await decide(result.data.id)).status,401)
})

test('action configuration requires signing, independent keys and strict detection',async t=>{
 const {env}=await setup(t)
 for(const invalid of [
  c=>{delete c.auditKeyEnv},c=>{c.clients[0].strict=false},
  c=>{c.clients[0].actions.approvalKeyEnv='GRANT'},
  c=>{c.clients[0].actions.rules[0].fields.recipient='Secret'},
  c=>{c.clients[0].actions.rules[0].maxAmountMinor=-1}
 ]){
  const cfg=structuredClone(settings)
  invalid(cfg)
  assert.throws(()=>createGateway(cfg,{env}))
 }
})

test('dedicated operator pauses actions and stale commands fail closed',async t=>{
 const cfg=structuredClone(settings)
 cfg.clients.push({id:'operator',keyEnv:'OPERATOR',operations:['governance'],grantKeyEnv:'OPS_SIGN',purposes:['operations']})
 const {call,env,propose,decide}=await setup(t,{},cfg)
 const command=body=>call('governance',body,{client:'operator',serviceKey:env.OPERATOR,key:env.OPS_SIGN,purpose:'operations'})
 assert.equal((await call('governance',{command:'status'})).status,403)
 const {data}=await propose()
 const {revision,instance,pending}= (await command({command:'status'})).data
 assert.equal(pending,1)
 const paused=await command({command:'pause',revision,instance})
 assert.equal(paused.data.paused,true)
 assert.equal(paused.data.pending,0)
 assert.equal((await command({command:'resume',revision,instance})).status,409)
 assert.equal((await propose()).status,403)
 assert.equal((await command({command:'resume',revision:paused.data.revision,instance})).data.paused,false)
 assert.equal((await decide(data.id)).status,403)
 assert.equal((await propose()).status,200)
})

import {sharedQuota} from '../proxy/quota.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const exec=promisify(execFile)
const send=async(url,options)=>{
 const args=JSON.parse(options.body)
 const {stdout}=await exec('redis-cli',['--raw',...args.map(String)],{timeout:3000})
 assert.match(stdout.trim(),/^\d+$/)
 return Response.json({result:Number(stdout)})
}
const config={namespace:randomUUID(),url:'https://unused.invalid',key:'fake'}
const a=sharedQuota(config,send),b=sharedQuota(config,send)
const c={id:'test',rpm:3,concurrency:1}
const batch=await Promise.all(Array.from({length:8},(_,i)=>(i%2?a:b)(c,randomUUID(),30000)))
assert.equal(batch.filter(r=>r.wait===0).length,1)
await batch.find(r=>!r.wait).release()
assert.equal((await a(c,randomUUID(),50)).wait,0)
await new Promise(resolve=>setTimeout(resolve,100))
const third=await b(c,randomUUID(),30000)
assert.equal(third.wait,0)
await third.release()
assert.ok((await a(c,randomUUID(),30000)).wait>0)
assert.equal((await b({...c,id:'different'},randomUUID(),30000)).wait,0)
const nonce=randomUUID(), shared={id:'grant',rpm:50,concurrency:2}
const lease=await a(shared,randomUUID(),5000,nonce)
assert.equal(lease.wait,0)
await lease.release()
await assert.rejects(b(shared,randomUUID(),5000,nonce),/permission_denied/)
console.log('Redis concurrency, lease expiry, shared RPM and tenant isolation passed')


// Exercise the complete HTTP admission path on two gateway instances backed
// by one Redis. Requests use independent opaque IDs and synthetic data.
const {createGateway}=await import('../proxy/server.mjs')
const {issueGrant}=await import('../proxy/controls.mjs')
const {once}=await import('node:events')
const env={CLIENT:randomUUID(),UP:randomUUID(),STORE:randomUUID(),GRANT:randomUUID()}
const raw={provider:{url:'https://model.invalid/v1/chat/completions',model:'test',keyEnv:'UP',region:'local'},
 sharedQuota:{url:config.url,keyEnv:'STORE',namespace:randomUUID()},
 clients:[{id:'workload',keyEnv:'CLIENT',concurrency:1,rpm:4,grantKeyEnv:'GRANT',purposes:['summary']}]}
let online=true,calls=0
const options={env,audit:()=>{},quotaSend:(url,opts)=>{
 if(!online)throw Error()
 return send(url,opts)
},send:async(_,opts)=>{
 assert.equal(JSON.parse(opts.body).messages[0].content,'[EMAIL_1]')
 calls++
 return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Done'}}]})
}}
const servers=[createGateway(raw,options),createGateway(raw,options)]
const body=JSON.stringify({model:'test',messages:[{role:'user',content:'demo@example.org'}]})
function grant(){
 return issueGrant({key:env.GRANT,approved:true,client:'workload',operation:'chat',region:'local',
  model:'test',purpose:'summary',body})
}
async function post(i,ticket=grant()){
 const url='http://127.0.0.1:'+servers[i].address().port+'/v1/chat/completions'
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',
  authorization:'Bearer '+env.CLIENT,'x-veilmark-grant':ticket},body,signal:AbortSignal.timeout(10000)})
 await r.text()
 return r.status
}
try{
 for(const server of servers){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
 }
 const ticket=grant()
 assert.equal(await post(0,ticket),200)
 assert.equal(await post(1,ticket),403)
 servers[0].shutdown()
 online=false
 assert.equal(await post(1),503)
 assert.equal(calls,1)
 online=true
 // Lease release is asynchronous after HTTP completion.
 for(let i=0;i<50;i++){
  const status=await post(1)
  if(status===200)break
  assert.equal(status,429)
  await new Promise(resolve=>setTimeout(resolve,50))
 }
 assert.equal(calls,2)
 console.log('Two HTTP instances, replay denial, drain, store outage and recovery passed')
}finally{
 for(const s of servers)if(s.listening)s.shutdown()
}

// Two replicas share anti-replay state. Pending ciphertext is deliberately local.
const {actionDemo,settings,refund}=await import('../examples/actions.mjs')
const actionsConfig=structuredClone(settings)
actionsConfig.sharedQuota={url:config.url,keyEnv:'STORE',namespace:randomUUID()}
actionsConfig.clients[0].concurrency=8
const first=await actionDemo({quotaSend:send},actionsConfig)
const second=await actionDemo({quotaSend:send,env:first.env,authorizeAction:async()=>true},actionsConfig)
try{
 const payload={...first.identity,...refund}
 const grant=issueGrant({key:first.env.GRANT,approved:true,client:'support',operation:'propose',
  purpose:'billing',model:'demo',region:'in',body:JSON.stringify(payload)})
 const proposal=await first.call('propose',payload,{grant})
 assert.equal(proposal.status,200)
 assert.equal((await second.call('propose',payload,{grant})).status,403)
 const approval={...first.identity,id:proposal.data.id,decision:'approve'}
 assert.equal((await second.call('decide',approval)).status,403)
 assert.equal((await first.call('decide',approval)).status,200)
 assert.equal(first.executions.length,1)
 assert.equal(second.executions.length,0)
 console.log('Shared grant replay blocked and approval pinned to originating replica')
}finally{first.server.shutdown();second.server.shutdown()}

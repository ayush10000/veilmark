// SPDX-License-Identifier: Apache-2.0
import {sandbox,config} from '../examples/assistant.mjs'
import {randomUUID} from 'node:crypto'
import {createHistogram} from 'node:perf_hooks'
import assert from 'node:assert/strict'

const settings=structuredClone(config)
settings.clients[0].rpm=60000
settings.clients[0].concurrency=8
const times=createHistogram()
let chats=0,reads=0
const {server,call}=await sandbox({
 send:async(_,opts)=>{
  const text=JSON.parse(opts.body).messages[0].content
  assert.equal(text,'Email [EMAIL_1].')
  chats++
  return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'OK'}}]})
 },
 lookupPayment:async()=>{reads++;return 'pending'}
},settings)
const start=performance.now()
try{
 await Promise.all(Array.from({length:8},async()=>{
  for(let i=0;i<25;i++){
   const account={subject:randomUUID(),session:randomUUID(),role:'customer',personalize:true}
   let ticket
   for(let turn=0;turn<5;turn++){
    const before=performance.now()
    const result=await call({...account,ticket,displayName:ticket?undefined:'Aarav Mehta',
      ...turn===4?{action:'last_payment'}:{action:'chat',text:'Email demo'+i+'@example.org.'}})
    assert.equal(result.status,200)
    assert.equal(result.data.greeting,'Hi Aarav Mehta!')
    assert.equal(result.data.message,turn===4?'Your latest payment is pending.':'OK')
    ticket=result.data.ticket
    times.record(Math.max(1,Math.round((performance.now()-before)*1000)))
   }
  }
 }))
 assert.equal(chats,800)
 assert.equal(reads,200)
 console.log({requests:times.count,chats,reads,p95ms:times.percentile(95)/1000,elapsedMs:performance.now()-start})
}finally{server.shutdown()}

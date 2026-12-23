// SPDX-License-Identifier: Apache-2.0
import {performance,createHistogram} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {actionDemo,settings,refund} from '../examples/actions.mjs'
const cfg=structuredClone(settings)
Object.assign(cfg.clients[0],{rpm:60000,concurrency:8})
const {server,call,sent,executions}=await actionDemo({},cfg)
const hist=createHistogram()
try{
 await Promise.all(Array.from({length:8},async(_,worker)=>{
  for(let i=0;i<50;i++){
   const start=performance.now()
   const proposal=await call('propose',{...refund,amountMinor:100+worker*50+i})
   assert.equal(proposal.status,200)
   const decision=i%2?'reject':'approve'
   const result=await call('decide',{decision,id:proposal.data.id})
   assert.equal(result.data.status,i%2?'rejected':'completed')
   hist.record(Math.max(1,Math.round((performance.now()-start)*1000)))
  }
 }))
 assert.equal(server.actionStatus().pending,0)
 assert.equal(sent.length,400)
 assert.equal(executions.length,200)
 assert.equal(new Set(executions.map(x=>x.idempotencyKey)).size,200)
 assert.equal(new Set(executions.map(x=>x.amountMinor)).size,200)
 assert.ok(executions.every(x=>x.amountMinor%2===0))
 console.log({proposals:sent.length,executed:executions.length,rejected:200,p95RoundTripMs:hist.percentile(95)/1000})
}finally{server.shutdown()}

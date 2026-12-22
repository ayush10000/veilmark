import {parseStream,encodeStream} from '../proxy/stream.mjs'
import {sharedQuota} from '../proxy/quota.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
const event=(delta,finish_reason=null)=>'data: '+JSON.stringify({choices:[{delta,finish_reason,index:0}]})+'\r\n\r\n'
const end=event({},'stop')+'data: [DONE]\r\n\r\n'
test('parse complete messages with UTF-8 and arbitrary token boundaries',()=>{
 const s=': keepalive\r\n\r\n'+event({role:'assistant'})+event({content:'₹ hello@'})+event({content:'example.org'})+end
 assert.equal(parseStream(Buffer.from(s)).content,'₹ hello@example.org')
 const out=encodeStream({choices:[{message:{content:'[EMAIL_1]'},finish_reason:'stop'}]})
 assert.equal(parseStream(Buffer.from(out)).content,'[EMAIL_1]')
})
test('reject incomplete, mixed, malformed and tool-call streams',()=>{
 for(const s of [event({content:'ok'}),event({content:'ok'})+'data: [DONE]',end+end,
  event({tool_calls:[]})+end,event({role:'user'})+end,event({refusal:'x'})+end,
  'data: {}\n\n'+end,event({content:'x'},'tool_calls')+end,event({content:'foo@'},'length')+'data: [DONE]']){
  assert.throws(()=>parseStream(Buffer.from(s)))
 }
})
test('quota store errors never silently admit a job',async()=>{
 for(const send of [async()=>Response.json({error:'error'}),async()=>new Response('bad'),async()=>{throw Error()}]){
  const acquire=sharedQuota({namespace:'test',key:'demo',url:'https://quota.invalid/'},send)
  await assert.rejects(acquire({id:'demo',concurrency:1,rpm:5},'job',60000),/quota_unavailable/)
 }
})


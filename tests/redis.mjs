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


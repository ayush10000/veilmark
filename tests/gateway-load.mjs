// Local closed-loop HTTP benchmark. Uses named pipes on Windows and Unix sockets elsewhere.
import {createHistogram} from 'node:perf_hooks'
import {createGateway} from '../proxy/server.mjs'
import {request} from 'node:http'
import {once} from 'node:events'
import {randomUUID,randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'

const key=()=>randomBytes(32).toString('hex')
const env={CLIENT:key(),PROVIDER:key()}
const socketPath=process.platform==='win32'?'\\\\.\\pipe\\veil-'+randomUUID():join(tmpdir(),randomUUID()+'.sock')
const soak=process.argv.includes('--soak')
const seconds=soak?Number(process.env.SOAK_SECONDS||300):0,rate=Number(process.env.SOAK_RPS||40)
assert.ok(Number.isInteger(seconds)&&seconds<259201&&(!soak||seconds>=5))
assert.ok(Number.isInteger(rate)&&rate>=1&&rate<=900)
const N=soak?seconds*rate:1000,concurrency=8,times=createHistogram(),scheduled=createHistogram()
let samples=0,peakMiB=0,endMiB=0,firstMiB=0
let maxLag=0
let calls=0,bad=0,events=0
const server=createGateway({
 provider:{url:'https://mock.invalid/v1/chat/completions',model:'demo',keyEnv:'PROVIDER'},
 clients:[{id:'bench',keyEnv:'CLIENT',rpm:60000,concurrency}],
 workers:2
},{env,audit:()=>events++,send:async(_,opts)=>{
 calls++
 const q=JSON.parse(opts.body)
 if(q.messages[0].content!=='Email [EMAIL_1]. Call [PHONE_1].')bad++
 return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Pay demo@bank'}}]})
}})
function run(i,due){
 const start=performance.now(),blocked=i%5===0
 return new Promise((resolve,reject)=>{
  const req=request({socketPath,agent:false,path:'/v1/chat/completions',method:'POST',headers:{
   authorization:'Bearer '+env.CLIENT,'content-type':'application/json'
  }},res=>{
   let text=''
   res.on('data',b=>text+=b)
   res.on('end',()=>{
    const end=performance.now()
    times.record(Math.max(1,Math.round((end-start)*1000)))
    scheduled.record(Math.max(1,Math.round((end-(due??start))*1000)))
    try{
     const obj=JSON.parse(text)
     assert.equal(res.statusCode,blocked?403:200)
     if(blocked)assert.equal(obj.error.code,'input_blocked')
     else assert.equal(obj.choices[0].message.content,'Pay [UPI_1]')
     resolve()
    }catch(e){reject(e)}
   })
  })
  req.on('error',reject)
  req.setTimeout(15000,()=>req.destroy(Error('Gateway did not respond')))
  req.end(JSON.stringify({model:'demo',messages:[{role:'user',content:blocked?'OTP: 123456':'Email u'+i+'@example.org. Call 9876543210.'}]}))
 })
}
server.listen(socketPath)
await once(server,'listening')
try{
 const start=performance.now()
 const monitor=setInterval(()=>{
  endMiB=Math.round(process.memoryUsage.rss()/1048576)
  firstMiB||=endMiB
  peakMiB=Math.max(peakMiB,endMiB)
  if(++samples%60===0)console.log({seconds:samples,completed:times.count,rssMiB:endMiB})
 },1000)
 monitor.unref()
 const jobs=await Promise.allSettled(Array.from({length:concurrency},async(_,offset)=>{
  for(let i=offset;i<N;i+=concurrency){
   const due=soak?start+i*1000/rate:undefined
   if(soak){
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,due-performance.now())))
    maxLag=Math.max(maxLag,performance.now()-due)
   }
   await run(i,due)
  }
 }))
 clearInterval(monitor)
 const sec=(performance.now()-start)/1000
 for(const j of jobs)if(j.status==='rejected')throw j.reason
 assert.equal(times.count,N)
 assert.equal(calls,N-Math.ceil(N/5))
 assert.equal(events,N)
 assert.equal(bad,0)
 const pct=n=>times.percentile(n)/1000
 if(soak)console.log({elapsed:sec,firstMiB,peakMiB,maxLag,endMiB,scheduledP95ms:scheduled.percentile(95)/1000})
 console.log({N,concurrency,mockCalls:calls,withheld:N-calls,bad,requestsPerSec:Math.round(N/sec),p50ms:pct(50),p95ms:pct(95),p99ms:pct(99)})
}finally{server.shutdown()}

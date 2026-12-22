// Local closed-loop HTTP benchmark. Uses named pipes on Windows and Unix sockets elsewhere.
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
const seconds=soak?300:0, rate=40
const N=soak?seconds*rate:1000, concurrency=8, times=[]
const rss=[]
let maxLag=0
let calls=0,bad=0,events=0
const server=createGateway({
 provider:{url:'https://mock.invalid/v1/chat/completions',model:'demo',keyEnv:'PROVIDER'},
 clients:[{id:'bench',keyEnv:'CLIENT',rpm:4000,concurrency}],
 workers:2
},{env,audit:()=>events++,send:async(_,opts)=>{
 calls++
 const q=JSON.parse(opts.body)
 if(q.messages[0].content!=='Email [EMAIL_1]. Call [PHONE_1].')bad++
 return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Pay demo@bank'}}]})
}})
function run(i){
 const start=performance.now(),blocked=i%5===0
 return new Promise((resolve,reject)=>{
  const req=request({socketPath,agent:false,path:'/v1/chat/completions',method:'POST',headers:{
   authorization:'Bearer '+env.CLIENT,'content-type':'application/json'
  }},res=>{
   let text=''
   res.on('data',b=>text+=b)
   res.on('end',()=>{
    times.push(performance.now()-start)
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
  req.end(JSON.stringify({model:'demo',messages:[{role:'user',content:blocked?'OTP: 123456':'Email u'+i+'@example.org. Call 9876543210.'}]}))
 })
}
server.listen(socketPath)
await once(server,'listening')
try{
 const start=performance.now()
 const monitor=setInterval(()=>{
  rss.push(Math.round(process.memoryUsage.rss()/1048576))
  if(rss.length%60===0) console.log({seconds:rss.length,completed:times.length,rssMiB:rss.at(-1)})
 },1000)
 monitor.unref()
 const jobs=await Promise.allSettled(Array.from({length:concurrency},async(_,offset)=>{
  for(let i=offset;i<N;i+=concurrency){
   if(soak){
    const due=start+i*1000/rate
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,due-performance.now())))
    maxLag=Math.max(maxLag,performance.now()-due)
   }
   await run(i)
  }
 }))
 clearInterval(monitor)
 const sec=(performance.now()-start)/1000
 for(const j of jobs)if(j.status==='rejected')throw j.reason
 assert.equal(times.length,N)
 assert.equal(calls,N*0.8)
 assert.equal(events,N)
 assert.equal(bad,0)
 times.sort((a,b)=>a-b)
 const pct=n=>+times[Math.ceil(N*n/100)-1].toFixed(2)
 if(soak)console.log({elapsed:sec,peakMiB:Math.max(...rss),maxLag,endMiB:rss.at(-1)})
 console.log({N,concurrency,mockCalls:calls,withheld:N-calls,bad,requestsPerSec:Math.round(N/sec),p50ms:pct(50),p95ms:pct(95),p99ms:pct(99)})
}finally{server.shutdown()}

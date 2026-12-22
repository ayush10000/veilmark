/* SPDX-License-Identifier: Apache-2.0
   Entirely local. Offers work at fixed times, even when the workers are busy. */
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import { performance, createHistogram } from 'node:perf_hooks'
import os from 'node:os'
import {writeFileSync} from 'node:fs'
import {redact} from 'veilmark'

const now=()=>performance.now()
const forms=[
 ['Mera PAN ABCDE1234F hai. Call +91 98765 43210.', 'Mera PAN [PAN_1] hai. Call [PHONE_1].'],
 ['My name is Ravi Rao. Email demo@example.org and UPI demo@bank.', 'My name is [NAME_1]. Email [EMAIL_1] and UPI [UPI_1].'],
 ['OTP: 123456',null],
 ['Aadhaar १२३४-५६७८-९०१२','Aadhaar [AADHAAR_1]'],
 ['Bank account no. 123456789012','Bank account no. [ACCOUNT_1]'],
 ['Please review the refund.','Please review the refund.'],
 ['Reference Project Indigo','Reference [CUSTOM_1]',{terms:['Project Indigo']}],
 ['PAN: ABCDE1234F',null,{block:['PAN']}]
]
function fixture(n,shape){
 const [raw,expected,policy]=forms[n%forms.length]
 const length=shape==='limit'?50000:shape==='mixed'&&n%10===0?4096:256
 const label='Ticket '+n+'. '
 const pad=label+'Please review this synthetic transaction. '.repeat(1300).slice(0,length-label.length-raw.length-1)+' '
 return [pad+raw, expected===null?null:pad+expected,policy]
}
function check([input,expected,policy]){
 const start=now()
 try{
  const result=redact(input,policy)
  const elapsed=now()-start
  const decision=expected===null?'blocked':expected===input?'unchanged':'masked'
  return {elapsed,decision,ok:result.text===expected&&result.decision===decision}
 }catch{return {elapsed:now()-start,decision:'exception',ok:false}}
}
if(!isMainThread){
 parentPort.on('message',({n,shape,due})=>parentPort.postMessage({...check(fixture(n,shape)),due}))
 for(let n=0;n<128;n++)if(!check(fixture(n,'mixed')).ok)throw Error('Fixture warm-up mismatch')
 parentPort.postMessage('ready')
}else{
 const profiles={
  baseline:[['baseline','mixed',200,30,100]],
  smoke:[['smoke','mixed',100,3,150]],
  standard:[['short','short',500,10,100],['steady','mixed',500,30,100],['burst','mixed',2000,10,150],['limit','limit',15,15,350]],
  soak:[['soak','mixed',300,600,150]],
  overload:[['stress','mixed',8000,5,150]]
 }
 const profile=process.argv[2]||'standard'
 if(!Object.hasOwn(profiles,profile))throw Error('Choose baseline, smoke, standard, soak or overload')
 const workers=Math.min(2,os.availableParallelism()),capacity=64
 const report={profile,utc:new Date().toISOString(),node:process.version,platform:os.platform(),cpu:os.cpus()[0].model,workers,capacity,results:[]}
 const ms=x=>Math.round(x*1000)/1000
 function latency(h){
  return h.count?Object.fromEntries([50,95,99,100].map(q=>['p'+q,ms(h.percentile(q)/1e6)])):null
 }
 function run([name,shape,rate,seconds,target]){
  return new Promise((resolve,reject)=>{
   const pool=[],idle=[],queue=[],end=createHistogram(),service=createHistogram()
   const planned=rate*seconds
   let next=0,done=0,failed=0,dropped=0,peakQueue=0,start,tick,monitor,peakRSS=0,stopped=false,cpu
   const decisions={masked:0,blocked:0,unchanged:0,exception:0}
   const sample=()=>{peakRSS=Math.max(peakRSS,process.memoryUsage.rss())}
   const timeout=setTimeout(()=>finish(Error('Timed out waiting for workers')),seconds*1000+30000)
   async function finish(error){
    if(stopped)return
    stopped=true
    clearInterval(tick);clearInterval(monitor);clearTimeout(timeout)
    const duration=(now()-start)/1000
    sample()
    const usage=cpu&&process.cpuUsage(cpu)
    await Promise.all(pool.map(w=>w.terminate()))
    if(error)return reject(error)
    const totalMs=latency(end)
    resolve({name,shape,rate,seconds,planned,done,failed,dropped,decisions,peakQueue,
     durationSeconds:ms(duration),completedPerSec:ms(done/Math.max(seconds,duration)),
     peakProcessMiB:ms(peakRSS/1048576),cpuSeconds:ms((usage.user+usage.system)/1e6),
     totalMs,redactMs:latency(service),targetP95Ms:target,
     pass:done===planned&&!failed&&!dropped&&totalMs?.p95<=target})
   }
   function pump(){
    if(stopped)return
    const t=now()
    while(next<planned&&start+next*1000/rate<=t){
     const job={n:next,shape,due:start+next*1000/rate}
     next++
     if(idle.length)idle.pop().postMessage(job)
     else if(queue.length<capacity)queue.push(job)
     else dropped++
    }
    peakQueue=Math.max(peakQueue,queue.length)
    if(done+dropped===planned)finish()
   }
   for(let i=0;i<workers;i++){
    const w=new Worker(new URL(import.meta.url))
    pool.push(w)
    w.on('error',finish)
    w.on('exit',()=>{if(!stopped)finish(Error('Worker stopped unexpectedly'))})
    w.on('message',r=>{
     if(stopped)return
     if(r==='ready'){
      idle.push(w)
      if(idle.length===workers){
       sample();cpu=process.cpuUsage();start=now()
       monitor=setInterval(sample,100);tick=setInterval(pump,1);pump()
      }
      return
     }
     end.record(Math.max(1,Math.round((now()-r.due)*1e6)))
     service.record(Math.max(1,Math.round(r.elapsed*1e6)))
     decisions[r.decision]++;done++;if(!r.ok)failed++
     if(queue.length)w.postMessage(queue.shift())
     else idle.push(w)
     if(done+dropped===planned)finish()
    })
   }
  })
 }
 for(const scenario of profiles[profile]){
  const row=await run(scenario)
  report.results.push(row)
  console.log(JSON.stringify(row))
  if(!row.pass)process.exitCode=1
 }
 writeFileSync('load-'+profile+'.json',JSON.stringify(report,null,2)+'\n')
}

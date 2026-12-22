// SPDX-License-Identifier: Apache-2.0
import {Worker} from 'node:worker_threads'

export class Failure extends Error {
 constructor(status,code){super(code);this.status=status}
}

export function createPool(size,timeout){
 const workers=new Set(),queue=[]
 let closed=false
 function retire(slot){
  if(!workers.delete(slot))return
  slot.worker.terminate().catch(()=>{})
  if(slot.job)slot.job.finish(new Failure(503,'inspection_unavailable'))
  dispatch()
 }
 function spawn(){
  const worker=new Worker(new URL('./scan.mjs',import.meta.url),{env:{},execArgv:[]})
  const slot={worker,job:null}
  workers.add(slot)
  worker.on('error',()=>retire(slot))
  worker.on('exit',()=>retire(slot))
  worker.on('message',result=>{
   if(!workers.has(slot)||!slot.job)return
   const job=slot.job
   slot.job=null
   job.finish(null,result)
   dispatch()
  })
  return slot
 }
 function dispatch(){
  while(queue.length&&!closed){
   let slot=[...workers].find(w=>!w.job)
   if(!slot&&workers.size>=size)return
   const job=queue.shift()
   try{
    slot??=spawn()
    slot.job=job
    slot.worker.postMessage(job.data)
   }catch{
    job.finish(new Failure(503,'inspection_unavailable'))
    if(slot)retire(slot)
   }
  }
 }
 return {
  inspect(data){
   return new Promise((resolve,reject)=>{
    if(closed||queue.length>=32)return reject(new Failure(503,'inspector_busy'))
    const job={data,finish(err,value){clearTimeout(timer);if(err)reject(err);else resolve(value)}}
    const timer=setTimeout(()=>{
     const i=queue.indexOf(job)
     if(i>=0){queue.splice(i,1);job.finish(new Failure(503,'inspection_timeout'));return}
     const slot=[...workers].find(w=>w.job===job)
     if(slot)retire(slot)
    },timeout)
    queue.push(job)
    dispatch()
   })
  },
  close(){
   closed=true
   for(const job of queue.splice(0))job.finish(new Failure(503,'closing'))
   for(const slot of workers)retire(slot)
  }
 }
}

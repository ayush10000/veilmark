// SPDX-License-Identifier: Apache-2.0
import {parentPort} from 'node:worker_threads'
import {redact} from '../index.mjs'

// Inspect each field independently. Reject suspicious joins across messages,
// since a match cannot be safely assigned to either original role.
function inspect({messages,policy}){
 const counts={},safe=[],labels=new Map()
 for(const {role,content} of messages){
  const result=redact(content,policy)
  if(result.text===null)return {denied:true}
  let from=0,value=''
  for(const {type,start,end} of result.entities){
   counts[type]=(counts[type]||0)+1
   if(!labels.has(type))labels.set(type,new Map())
   const map=labels.get(type),raw=content.slice(start,end)
   if(!map.has(raw))map.set(raw,map.size+1)
   value+=content.slice(from,start)+'['+type.toUpperCase()+'_'+map.get(raw)+']'
   from=end
  }
  value+=content.slice(from)
  if(value.length>50000)return {denied:true}
  safe.push({role,content:value})
 }
 const parts=safe.map(m=>m.content)
 if(parts.length>1){
  const trimmed=parts.map(s=>s.trim())
  for(const sep of ['', ' ']){
   const combined=redact(trimmed.join(sep),policy)
   if(combined.text===null)return {denied:true}
   let boundary=0
   for(const s of trimmed.slice(0,-1)){
    boundary+=s.length
    if(combined.entities.some(e=>e.start<boundary && e.end>boundary+sep.length))return {denied:true}
    boundary+=sep.length
   }
  }
 }
 return {safe,counts}
}
parentPort.on('message',job=>{
 try{parentPort.postMessage(inspect(job))}
 catch{parentPort.postMessage({failed:true})}
})

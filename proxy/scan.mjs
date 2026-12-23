// SPDX-License-Identifier: Apache-2.0
import {parentPort} from 'node:worker_threads'
import {redactHybrid} from './context.mjs'
import {redact as rules} from '../index.mjs'

// Inspect each field independently. Reject suspicious joins across messages,
// since a match cannot be safely assigned to either original role.
function inspect({messages,policy,ml,bind}){
 // A wider ML mask could otherwise hide a cross-turn or part discrepancy.
 // Preserve the original rule-only decision on every boundary before enrichment.
 if(!ml)return pass(messages,policy,rules)
 if(messages.length>1||messages.some(m=>m.parts?.length>1)){
  const baseline=pass(messages,policy,rules)
  if(baseline.denied)return baseline
 }
 return pass(messages,policy,redactHybrid,bind)
}
function pass(messages,policy,redact,bind){
 const counts={},safe=[],labels=new Map()
 let wholeNames=[]
 if(messages.length>1&&policy.strict){
  const joint=messages.map(m=>m.content).join(' ')
  const shared=redact(joint,policy)
  if(shared.text===null)return {denied:true}
  wholeNames=shared.entities.filter(e=>e.type==='Name')
 }
 let position=0
 // Inspect raw context as well as the masked boundary checks below.
 if(messages.length>1&&policy.strict){
  const raw=messages.map(m=>m.content.trim())
  for(const separator of ['',' ']){
   if(redact(raw.join(separator),policy).text===null)return {denied:true}
  }
 }
 for(const {role,content,parts} of messages){
  const result=redact(content,policy)
  if(result.text===null)return {denied:true}
  // Do not release a bare name when an earlier turn identified it. Fail
  // closed when a field scan and the full transcript disagree on a span.
  for(const span of wholeNames){
   if(span.start>=position&&span.end<=position+content.length&&
     !result.entities.some(e=>position+e.start<=span.start&&position+e.end>=span.end))return {denied:true}
  }
  position+=content.length+1
  // Flatten only text parts. A join can conceal a value previously bounded
  // by an array edge, so every independent match must still be covered.
  if(parts?.length>1){
   let offset=0
   for(const part of parts){
    const separate=redact(part,policy)
    if(separate.text===null||separate.entities.some(hit=>!result.entities.some(span=>
      span.start<=offset+hit.start&&span.end>=offset+hit.end)))return {denied:true}
    offset+=part.length
   }
   // Reject ambiguous policy terms or secrets introduced by adding whitespace.
   if(redact(parts.join(' '),policy).text===null)return {denied:true}
  }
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
 if(bind){
  const bindings=[]
  for(const [type,map] of labels)for(const [value,index] of map){
   bindings.push({type,value,label:'['+type.toUpperCase()+'_'+index+']'})
  }
  return {safe,counts,bindings}
 }
 return {safe,counts}
}
parentPort.on('message',job=>{
 try{parentPort.postMessage(inspect(job))}
 catch{parentPort.postMessage({failed:true})}
})

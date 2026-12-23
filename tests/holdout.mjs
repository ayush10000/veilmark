// SPDX-License-Identifier: Apache-2.0
// Private, fully labeled JSONL. Never echo records, label values or input paths.
import {createReadStream} from 'node:fs'
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'
import {redact as rules,types} from '../index.mjs'
import {redactHybrid} from '../proxy/context.mjs'
const validate=ok=>{if(!ok)throw Error('invalid record')}
const ratio=(n,d)=>d?n/d:null
export async function assess(lines,{ml=true}={}){
 const redact=ml?redactHybrid:rules
 const t={documents:0,positive:0,covered:0,exact:0,predicted:0,critical:0,
  criticalCovered:0,secretMisses:0,secretDocuments:0,blockMisses:0,unnecessaryBlocks:0,
  partialAllowed:0,clean:0,cleanFlagged:0}
 const byKind=new Map()
 for await(const line of lines){
  const {text,expected,spans}=JSON.parse(line)
  validate(typeof text==='string'&&text.trim()&&Array.isArray(spans)&&spans.length<=1000&&
    ['blocked','masked','unchanged'].includes(expected)&&((expected==='unchanged')===(spans.length===0)))
  const r=redact(text,{strict:true})
  t.documents++
  t.predicted+=r.entities.length
  if(expected==='blocked'&&r.decision!=='blocked')t.blockMisses++
  if(expected!=='blocked'&&r.decision==='blocked')t.unnecessaryBlocks++
  if(expected==='unchanged'){
   t.clean++
   if(r.decision!=='unchanged')t.cleanFlagged++
  }
  let missed=false,previous=0,secret=false
  for(const {start,end,type,critical=false} of spans){
   validate(Number.isInteger(start)&&Number.isInteger(end)&&start>=previous&&end>start&&end<=text.length&&
    !/[\p{Cs}]/u.test(text.slice(start,end))&&(types.includes(type)||type==='Organization')&&typeof critical==='boolean')
   previous=end
   const hit=r.entities.some(e=>e.start<=start&&e.end>=end)
   const exact=r.entities.some(e=>e.start===start&&e.end===end&&e.type===type)
   const kind=byKind.get(type)||{n:0,full:0,exact:0}
   kind.n++
   if(hit)kind.full++
   if(exact)kind.exact++
   byKind.set(type,kind)
   t.positive++
   if(hit)t.covered++
   else missed=true
   if(exact)t.exact++
   if(type==='Secret'){secret=true;validate(expected==='blocked')}
   if(critical||type==='Secret'){
    t.critical++
    if(hit)t.criticalCovered++
   }
  }
  if(secret){
   t.secretDocuments++
   if(r.decision!=='blocked')t.secretMisses++
  }
  if(missed&&r.decision!=='blocked')t.partialAllowed++
 }
 const metrics={completeSpanRecall:ratio(t.covered,t.positive),
  criticalRecall:ratio(t.criticalCovered,t.critical),exactTypedPrecision:ratio(t.exact,t.predicted),
  cleanFlagRate:ratio(t.cleanFlagged,t.clean)}
 const checks={enoughRows:t.clean>=100&&t.critical>=10000&&t.secretDocuments>0,
  criticalRecall:metrics.criticalRecall>=0.9999,recall:metrics.completeSpanRecall>=0.999,
  precision:metrics.exactTypedPrecision>=0.99,noMissedBlocks:t.blockMisses===0&&t.secretMisses===0,
  noPartialAllowed:t.partialAllowed===0,noUnnecessaryBlocks:t.unnecessaryBlocks===0}
 return {totals:t,metrics,byKind:Object.fromEntries(byKind),checks,pass:Object.values(checks).every(Boolean)}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const report=await assess(createInterface({input:createReadStream(process.argv[2],{encoding:'utf8'}),crlfDelay:Infinity}),{ml:!process.argv.includes('--rules-only')})
  console.log(JSON.stringify(report,null,2))
  if(!report.pass)process.exitCode=1
 }catch{console.error('Unable to evaluate private set. Check format and limits.');process.exitCode=2}
}

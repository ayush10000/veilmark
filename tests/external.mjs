// Evaluator for MaskFlow AI's CC BY 4.0 IndiaPII benchmark, see docs/EVALUATION.md.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {redact as rules} from '../index.mjs'
import {redactHybrid} from '../proxy/context.mjs'
const redact=process.argv.includes('--ml')?redactHybrid:rules
import assert from 'node:assert/strict'
const bytes=readFileSync(process.argv[2])
const rows=bytes.toString('utf8').trim().split(/\r?\n/)
assert.ok(rows.length>=1)
const totals={docs:rows.length,blocked:0,partialDocs:0,positive:0,covered:0,hardNeg:0,flagged:0,predicted:0,exact:0}
const labels=new Map()
for(const line of rows){
 const {text,entities}=JSON.parse(line)
 const utf=[0]
 for(const char of text)utf.push(utf.at(-1)+char.length)
 const result=redact(text,{strict:process.argv.includes('--strict')})
 if(result.decision==='blocked')totals.blocked++
 totals.predicted+=result.entities.length
 let missed=false
 for(const {label,value_class:kind,start,end} of entities){
  assert.ok(/^[A-Z0-9_]{1,60}$/.test(label)&&['positive','hard_negative'].includes(kind))
  const a=utf[start],b=utf[end]
  assert.ok(a>=0&&b>a)
  if(!labels.has(label))labels.set(label,{n:0,full:0,overlap:0,exact:0})
  const l=labels.get(label)
  l.n++
  const overlap=result.entities.some(m=>m.start<b&&m.end>a)
  const full=result.entities.some(m=>m.start<=a&&m.end>=b)
  if(overlap)l.overlap++
  if(full)l.full++
  if(kind==='positive'){
   totals.positive++
   if(full)totals.covered++
   else missed=true
   if(result.entities.some(m=>m.start===a&&m.end===b)){totals.exact++;l.exact++}
  }else{
   totals.hardNeg++
   if(overlap)totals.flagged++
  }
 }
 if(missed&&result.decision!=='blocked')totals.partialDocs++
}
assert.ok(totals.positive>0&&totals.hardNeg>0)
console.log('Benchmark digest',createHash('sha256').update(bytes).digest('hex'))
console.log('Benchmark totals',JSON.stringify(totals))
for(const [kind,v] of labels)console.log('Benchmark group',kind,JSON.stringify(v))


if(process.argv.includes('--pinned')){
 // Regression guard for this synthetic set only. Also cap false alarms,
 // over-masking and blocks so a blanket mask/deny cannot pass.
 assert.equal(totals.docs,2000)
 assert.equal(totals.positive,12065)
 assert.equal(totals.hardNeg,1403)
 assert.ok(totals.covered>=11976 && totals.exact>=11477)
 assert.ok(totals.flagged<=295 && totals.blocked<=286 && totals.partialDocs<=52)
 assert.ok(totals.predicted<=13500)
}

if(process.argv.includes('--check-ml')){
 assert.equal(totals.docs,2000)
 assert.equal(totals.positive,12065)
 // Compare with the strict rule-only baseline. Limit extra spans and blocks as well.
 assert.ok(totals.covered>11976&&totals.partialDocs<52&&totals.exact>=11477)
 assert.ok(totals.flagged<=369&&totals.blocked<=286&&totals.predicted<=15000)
}

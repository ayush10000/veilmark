// SPDX-License-Identifier: Apache-2.0
import {writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {classes,schema,candidates,probabilities} from '../proxy/features.mjs'
import {trainHealth} from './health.mjs'
import {corpus} from './corpus.mjs'
import assert from 'node:assert/strict'

let state=4179
const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
const examples=[],weights=new Map(),documents=new Set()
for(const {text,labels} of corpus(random)){
 documents.add(text)
 let found=0
 // Hide most personal and place spellings while training. The learner must
 // rely on context when a new spelling was never in the training data.
 const anonymize=random()<0.9
 for(const {start,end,features:all} of candidates(text)){
  const overlap=labels.find(l=>start<l.end&&end>l.start)
  // For institutions retain only evidence about the last word (e.g. Bank).
  const keepEnding=overlap?.type==='Organization'&&end===overlap.end
  const features=anonymize&&overlap?all.filter(f=>!(keepEnding?
    /^(?:first|word):/:/^(?:first|last|word|tail):/).test(f)):all
  const gold=labels.find(l=>l.start===start&&l.end===end)
  if(gold)found++
  examples.push([features, gold?classes.indexOf(gold.type):0])
  for(const feature of features)if(!weights.has(feature))weights.set(feature,[0,0,0,0])
 }
 assert.equal(found,labels.length)
}
// Multinomial logistic regression with deterministic shuffling, decaying
// learning rate and per-epoch shrinkage. The background class is trained too.
for(let epoch=0;epoch<16;epoch++){
 for(let i=examples.length-1;i>0;i--){
  const j=Math.floor(random()*(i+1))
  ;[examples[i],examples[j]]=[examples[j],examples[i]]
 }
 const rate=0.12/(1+epoch*0.35)
 for(const [features,gold] of examples){
  const p=probabilities(features,weights)
  for(const key of features){
   const w=weights.get(key)
   for(let i=0;i<classes.length;i++)w[i]+=rate*((gold===i?1:0)-p[i])
  }
 }
 for(const w of weights.values())for(let i=0;i<w.length;i++)w[i]*=0.97
}
const rows=[...weights].map(([key,w])=>[key,w.map(v=>Math.round(v*1000))])
const model={schema,classes,scale:1000,rows,health:trainHealth()}
const data=JSON.stringify(model)+'\n'
const digest=createHash('sha256').update(data).digest('hex')+'\n'
for(const [name,value] of [['context-model.json',data],['context-model.sha256',digest]]){
 const file=new URL('../proxy/'+name,import.meta.url)
 if(process.argv.includes('--check'))assert.ok(readFileSync(file,'utf8')===value,'Model drift: '+name)
 else writeFileSync(file,value)
}
console.log({uniqueDocuments:documents.size,trainingSpans:examples.length,features:rows.length,bytes:data.length})

// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {redact} from '../index.mjs'
import {candidates,probabilities,classes,schema} from './features.mjs'

const file=name=>readFileSync(new URL('./context-model.'+name,import.meta.url))
const bytes=file('json')
if(createHash('sha256').update(bytes).digest('hex')!==file('sha256').toString().trim())
 throw Error('Context model integrity check failed')
const model=JSON.parse(bytes)
if(model.scale!==1000||model.schema!==schema||JSON.stringify(model.classes)!==JSON.stringify(classes)||
   !Array.isArray(model.rows)||!model.rows.length||model.rows.some(([key,w])=>
    typeof key!=='string'||!Array.isArray(w)||w.length!==classes.length||!w.every(Number.isFinite)))
 throw Error('Invalid context model')
const weights=new Map(model.rows.map(([k,w])=>[k,w.map(x=>x/model.scale)]))

const health={terms:new Set(model.health.terms),weights:new Map(model.health.rows.map(([k,v])=>[k,v/model.scale]))}

export function detect(text){
 const matches=[]
 for(const {start,end,features,medical} of candidates(text,health)){
  if(medical){
   matches.push({type:'Medical',start,end})
   continue
  }
  const probabilitiesByClass=probabilities(features,weights)
  const score=Math.max(...probabilitiesByClass)
  const label=probabilitiesByClass.indexOf(score)
  if(label!==0&&score>=(label===3?0.90:0.82))matches.push({type:classes[label],start,end,score})
 }
 return matches
}
export function redactHybrid(input,policy={}){
 return redact(input,policy,detect)
}

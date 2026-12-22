// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs'
import {redact} from '../index.mjs'
try{
 const {text,spans,show}=JSON.parse(readFileSync(0,'utf8'))
 const result=redact(text,{strict:true,mode:'solid'})
 if(result.text===null){
  process.stdout.write(JSON.stringify({decision:'blocked'}))
 }else{
  const regions=[...result.entities,...spans]
  let masked='',cursor=0
  for(const {start,end} of regions.sort((a,b)=>a.start-b.start)){
   if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>text.length)throw Error()
   if(end<=cursor)continue
   if(start>=cursor)masked+=text.slice(cursor,start)+'[MASKED]'
   cursor=end
  }
  masked+=text.slice(cursor)
  process.stdout.write(JSON.stringify({decision:regions.length?'masked':'unchanged',
   counts:result.counts,modelSpans:spans.length,...(show?{text:masked}:{})}))
 }
}catch{process.exitCode=2}

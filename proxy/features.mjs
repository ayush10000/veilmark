// SPDX-License-Identifier: Apache-2.0
// Shared by the trainer and the worker. All positions are UTF-16 offsets in
// the SDK-normalized text. Feature strings never leave this process.
export const classes=['Other','Name','Location','Organization']
export const schema='veilmark-span-v1'

export function healthFeatures(left,right){
 return ['bias','before:'+(left??'^'),'after:'+(right??'$')]
}

export function* candidates(text,health){
 const tokens=[]
 for(const m of text.matchAll(/\p{L}[\p{L}\p{M}]*(?:['’-][\p{L}\p{M}]+)*|\p{N}+|[^\s]/gu)){
  const s=m[0],start=m.index,end=start+s.length
  const proper=/^\p{Lu}[\p{Ll}\p{M}]/u.test(s)&&s.length<=48&&
    !/\p{Ll}\p{Lu}/u.test(s)&&!/[\w@]/.test(text[start-1]||'')&&!/[\w@]/.test(text[end]||'')
  tokens.push({start,end,word:s.toLowerCase(),proper})
 }
 let n=0
 for(let i=0;i<tokens.length;i++){
  if(health?.terms.has(tokens[i].word)){
   const features=healthFeatures(tokens[i-1]?.word,tokens[i+1]?.word)
   const logit=features.reduce((sum,k)=>sum+(health.weights.get(k)||0),0)
   if(logit>=1.4)yield {start:tokens[i].start,end:tokens[i].end,medical:true}
  }
  if(!tokens[i].proper)continue
  const before=tokens[i-1],first=tokens[i].word
  for(let j=i;j<tokens.length&&j<i+4&&tokens[j].proper;j++){
   if(j>i&&tokens[j].start-tokens[j-1].end>3)break
   if(++n>12000)throw new RangeError('Context model capacity exceeded')
   const after=tokens[j+1],last=tokens[j].word
   const left=before?.word??'^',right=after?.word??'$'
   const size=j-i+1
   const features=['bias','n:'+size,'left:'+left,'right:'+right,
    'prev:'+(tokens[i-2]?.word??'^'),'next:'+(tokens[j+2]?.word??'$'),
    'first:'+first,'last:'+last,'tail:'+last.slice(-3),
    'shape:'+size+':'+Number(!!before?.proper)+Number(!!after?.proper),
    'leftSize:'+left+':'+size,'rightSize:'+right+':'+size]
   if(before?.proper)features.push('continuesLeft')
   if(after?.proper)features.push('continuesRight')
   for(let k=i;k<=j;k++)features.push('word:'+tokens[k].word)
   yield {start:tokens[i].start,end:tokens[j].end,features}
  }
 }
}

export function probabilities(features,weights){
 const logits=[0,0,0,0]
 for(const feature of features){
  const w=weights.get(feature)
  if(w)for(let i=0;i<logits.length;i++)logits[i]+=w[i]
 }
 const max=Math.max(...logits)
 let sum=0
 for(let k=0;k<logits.length;k++)sum+=(logits[k]=Math.exp(logits[k]-max))
 return logits.map(x=>x/sum)
}

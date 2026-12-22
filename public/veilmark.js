// SPDX-License-Identifier: Apache-2.0
// Veilmark | local text inspection for modern browsers and Node.
(function(root){
'use strict'
const patterns={
 Secret:/\b(?:otp|pin|password|passcode|cvv)\b\s{0,12}(?:(?:is|hai)\b\s{0,12})?[:=-]?\s{0,12}([^\s,;]+)/gi,
 Email:/(?<![\w.!#$%&'*+/=?^_~{|}~-])[\w.!#$%&'*+/=?^_~{|}~-]{1,128}@[\w-]{1,64}(?:\.[\w-]{1,63})+/gi,
 UPI:/(?<![\w.!#$%&'*+/=?^_~{|}~-])[\w.!#$%&'*+/=?^_~{|}~-]{1,128}@[a-z][\w-]{1,50}/gi,
 PAN:/\b[a-z](?:[ .-]?[a-z]){4}(?:[ .-]?\d){4}[ .-]?[a-z]\b/gi,
 Account:/(?:account|a\/c|khata|खाता|acct)(?:\s{0,12}(?:number|no\.?|नंबर|is|hai|[:=#-])){0,4}\s{0,12}(\d(?:[ .-]?\d){7,17})(?!\d)/gi,
 Aadhaar:/(?<![+\d])\d(?:[ .-]{0,3}\d){11}(?!\d)/g,
 Phone:/(?<!\d)(?:(?:\+?91|0)[ \t().-]{0,5})?\(?[6-9](?:[ \t().-]{0,4}\d){9}(?!\d)/g,
 IFSC:/\b[a-z]{4}0[a-z0-9]{6}\b/gi,
 Name:/(?:\b[Mm]y name is|\b[Mm]era naam|\bI am|नाम है|\b[Nn]ame:)[ \t]+([A-Z][a-z]{1,32}(?:[ \t]+[A-Z][a-z]{1,32}){0,2})\b/g
}
const extra = [
 ['Secret', /\b\d(?:[ -]?\d){2,9}(?=\s+(?:is\s+)?(?:your\s+|my\s+)?(?:otp|pin|passcode|cvv)\b)/gi],
 ['Secret', /\b(?:bearer|api[_ -]?key|access[_ -]?token)\b[ \t]{0,12}[:=]?[ \t]+[^\s,;]+|\b(?:api[_ -]?key|access[_ -]?token)[:=][^\s,;]+/gi],
 ['Secret', /["'](?:otp|password|pin|passcode|cvv|api_key|access_token)["']\s{0,12}:\s{0,12}["']?[^"'\s,}]+/gi],
 ['Account', /\b(?:bank\s+)?(?:a\/c|acct|account)\s{0,12}(?:number|no\.?)?\s{0,12}[:=#-]?\s{0,12}(\d(?:[ .-]?\d){5,})/gi],
 ['Phone', /(?<!\d)91[ .-]{1,3}[6-9](?:[ .-]?\d){9}(?!\d)/g]
]
const types=Object.freeze([...Object.keys(patterns),'Custom'])
function normalize(s){
 let text='',offset=0,starts=[],ends=[]
 for(const c of s){
  const replacement=c.normalize('NFKC').replace(/\p{Cf}/gu,'').replace(/\p{Pd}/gu,'-').replace(/[०-९]/g,n=>String(n.charCodeAt(0)-2406))
  for(let i=0;i<replacement.length;i++){starts.push(offset);ends.push(offset+c.length)}
  offset+=c.length;text+=replacement
 }
 return {text,starts,ends}
}
function redact(input,options={}){
 if(!options || typeof options!=='object'||Array.isArray(options)||
    ![null,Object.prototype].includes(Object.getPrototypeOf(options))||
    Reflect.ownKeys(options).some(k=>!['block','terms','mode'].includes(k))){
   throw new TypeError('Unknown or invalid policy option.')
 }
 const {block=[],terms=[],mode='tokens'}=options
 if(typeof input!=='string'||input.length>50000)throw new TypeError('Expected text up to 50,000 characters.')
 if(!Array.isArray(block)||block.length>types.length||Array.from(block).some(k=>!types.includes(k))||!['tokens','solid'].includes(mode))throw new TypeError('Invalid redaction policy.')
 if(!Array.isArray(terms)||terms.length>30||Array.from(terms).some(t=>typeof t!=='string'||t.length>100||!normalize(t.trim()).text))throw new TypeError('Use up to 30 nonempty terms of 100 characters each.')
 const {text,starts,ends}=normalize(input),hits=[],deny=new Set(['Secret',...block])
 function add(k,a,b){
  if(hits.length>=10000)throw new Error('Too many matches. Split this text into smaller parts.')
  hits.push({type:k,start:starts[a],end:ends[b-1],blocked:deny.has(k)})
 }
 for(const [k,r] of [...Object.entries(patterns),...extra]){
  for(const m of text.matchAll(r)){
   const b=m.index+m[0].length
   if(k==='Aadhaar' && !deny.has(k) && /^91[ .-]{1,3}[6-9]/.test(m[0]))continue
   add(k,b-(m[1]||m[0]).length,b)
  }
 }
 for(const term of new Set(terms)){
  const rx=new RegExp(normalize(term.trim()).text.replace(/[.*+?^$()|[\]\\]/g,'\\$&'),'giu')
  // Scan overlapping phrases too (e.g. "aba" in "ababa").
  let m
  while((m=rx.exec(text))!==null){
   add('Custom',m.index,rx.lastIndex)
   rx.lastIndex=m.index+(text.codePointAt(m.index)>65535?2:1)
  }
 }
 // An email contains a UPI-like prefix. Avoid false policy decisions.
 const emailStarts=new Set(hits.filter(h=>h.type==='Email').map(h=>h.start))
 const spans=[]
 for(const h of hits.sort((a,b)=>a.start-b.start||b.end-a.end)){
  if(h.type==='UPI'&&emailStarts.has(h.start))continue
  const last=spans[spans.length-1]
  if(!last||h.start>=last.end){spans.push(h);continue}
  last.end=Math.max(last.end,h.end)
  if((h.blocked&&!last.blocked)||(h.blocked===last.blocked&&types.indexOf(h.type)<types.indexOf(last.type)))last.type=h.type
  last.blocked ||= h.blocked
 }
 const counts={},maps=new Map(),entities=[]
 let cursor=0,output=''
 for(const h of spans){
  const k=h.type,raw=input.slice(h.start,h.end)
  counts[k]=(counts[k]||0)+1
  if(!maps.has(k))maps.set(k,new Map())
  const map=maps.get(k)
  if(!map.has(raw))map.set(raw,map.size+1)
  const token=mode==='solid'?'████':'['+k.toUpperCase()+'_'+map.get(raw)+']'
  output+=input.slice(cursor,h.start)+token
  entities.push({...h,token})
  cursor=h.end
 }
 output+=input.slice(cursor)
 const blocked=spans.some(h=>h.blocked)
 return {text:blocked?null:output,decision:blocked?'blocked':spans.length?'masked':'unchanged',counts,entities}
}
const api=Object.freeze({redact,types})
if(typeof module==='object'&&module.exports)module.exports=api
else root.Veilmark=api
})(globalThis)

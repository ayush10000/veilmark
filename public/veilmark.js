// SPDX-License-Identifier: Apache-2.0
// Veilmark | local text inspection for modern browsers and Node.
(function(root){
'use strict'
const patterns={
 Secret:/\b(?:otp|pin|password|passcode|cvv)\b\s{0,12}(?:(?:is|hai)\b\s{0,12})?[:=-]?\s{0,12}([^\s,;]+)/gi,
 GSTIN:/\b\d{2}[a-z]{5}\d{4}[a-z][a-z0-9]z[a-z0-9]\b/gi,
 ABHA:/\b\d{2}[ -]\d{4}[ -]\d{4}[ -]\d{4}\b/g,
 DrivingLicence:/\b[a-z]{2}[ -]?\d{2}[ -]?(?:19|20)\d{2}[ -]?\d{7}\b/gi,
 Vehicle:/\b(?:[a-z]{2}[ -]?\d{1,2}[ -]?[a-z]{1,3}[ -]?\d{4}|\d{2}[ -]?bh[ -]?\d{4}[ -]?[a-z]{1,2})\b/gi,
 VoterID:/\b[a-z]{3}\d{7}\b/gi,
 Passport:/\b[a-z]\d{2}[ -]?\d{5}\b/gi,
 PostalCode:/\b(?:pin[ -]?code|postal(?:[ -]code)?|zip(?:[ -]code)?)\s{0,8}(?:is\s{1,6})?[:=-]?\s{0,8}([1-9]\d{5})\b/gi,
 Address:/\b(?:address|pata|deliver to|ship to|residing at|live at)\s{0,8}(?:(?:is|hai)\s{1,6})?[:=-]?\s{0,8}((?=[^;\n]{0,60}\d)[\p{L}\p{M}\d#][\p{L}\p{M}\d .,/#()'-]{5,219}?)(?=\s+(?:pin(?:[ -]?code)?|(?:zip|postal)[ -]?code|employee +id|phone|mobile|email|please|pls|contact|pan|aadhaar|city|state)\b|[;!?\n]|[.](?:\s+[A-Z][a-z]+\s|$)|$)/giu,
 Card:/(?<!\d)\d(?:[ .-]?\d){12,18}(?!\d)/g,
 Email:/(?<![\w.!#$%&'*+/=?^_~{|}~-])[\w.!#$%&'*+/=?^_~{|}~-]{1,128}[ \t]{0,3}@[ \t]{0,3}[\w-]{1,64}(?:\.[\w-]{1,63})+/gi,
 UPI:/(?<![\w.!#$%&'*+/=?^_~{|}~-])[\w.!#$%&'*+/=?^_~{|}~-]{1,128}[ \t]{0,3}@[ \t]{0,3}[a-z][\w-]{1,50}/gi,
 PAN:/\b[a-z](?:[ ./-]?[a-z]){4}(?:[ ./-]?\d){4}[ ./-]?[a-z]\b/gi,
 Account:/(?:account|a\/c|khata|खाता|acct)(?:\s{0,12}(?:number|no\.?|नंबर|is|hai|[:=#-])){0,4}\s{0,12}(\d(?:[ .-]?\d){7,17})(?!\d)/gi,
 Aadhaar:/(?<![+\d])\d(?:[ .-]{0,3}\d){11}(?!\d)/g,
 Phone:/(?<!\d)(?:(?:\+?91|0)[ \t().-]{0,5})?\(?[6-9](?:[ \t().-]{0,4}\d){9}(?!\d)/g,
 IFSC:/\b[a-z]{4}0[a-z0-9]{6}\b/gi,
 Name:/(?:\b[Mm]y name is|\b[Mm]era naam|\bI am|नाम है|\b[Nn]ame:)[ \t]+([A-Z][a-z]{1,32}(?:[ \t]+[A-Z][a-z]{1,32}){0,2})\b/g
}
const extra = [
 ['Name', /\b(?:aapka naam|mera nam|naam hai|my name's|full name|account holder|patient name|customer name|dear|regards|sincerely)[ ,:=-]{1,8}(\p{Lu}[\p{L}\p{M}'-]{1,40}(?: +\p{Lu}[\p{L}\p{M}'-]{1,40}){0,2})/gu],
 ['Name', /\[(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?: *(?:am|pm))?\] {0,8}((?!(?:agent|bot|customer|support|system|user|assistant|operator) *:)[\p{L}\p{M}][\p{L}\p{M}'-]{0,39}(?: +[\p{L}\p{M}][\p{L}\p{M}'-]{0,39}){0,3})(?= *:)/giu],
 ['ABHA', /\babha(?: +(?:number|no\.?|id))?[ :=#-]{0,8}(\d{14})\b/gi],
 ['Aadhaar', /(?<![\w*])(?:[xX*\u2022]{4}[ -]?){2}\d{4}\b/g],
 ['PostalCode', /\b(?:pin|pincode|postal code)[ :=-]{1,8}([1-9]\d{5})\b/gi],
 ['Name', /\b(?:patient|beneficiary|customer|applicant|holder|sender|recipient|employee|insured|member|claimant)(?: +name)? *[:=] *(\p{Lu}[\p{L}\p{M}'-]{1,40}(?: +\p{Lu}[\p{L}\p{M}'-]{1,40}){0,3})/giu],
 ['Secret', /\b(?:(?:login|verification|security|sign[ -]?in|authentication|one[ -]?time|2fa|mfa)\s+code|code\s+for\s+(?:login|verification|authentication|sign[ -]?in))\s{0,6}(?:is\s{0,6})?[:=-]?\s{0,6}\d(?:[ -]?\d){3,9}\b/gi],
 ['Email', /[\w.+-]{1,128}\s{0,6}(?:\[at\]|\(at\))\s{0,6}[\w-]{1,63}(?:\s{0,6}(?:\[dot\]|\(dot\)|\.)\s{0,6}[\w-]{1,63})+/gi],
 ['Phone', /\b(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)[ ,.-]{1,3}){9,11}(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/gi],
 ['Name', /(?:\b[Tt]his is|\b[Mm]y name is|\b[Ii] am|\b[Nn]ame:|\b[Cc]ontact)[ \t]+(\p{Lu}[\p{L}\p{M}'’-]{1,40}(?:[ \t]+\p{Lu}[\p{L}\p{M}'’-]{1,40}){1,3})/gu],
 ['Secret', /(?:ओटीपी|पासवर्ड|पिन)(?:[ \t:=.-]{0,6})(?:है[ \t]*)?[^\s,;।]+/gu],
 ['Secret', /\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,})\b/g],
 ['Secret', /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/g],
 ['Name', /(?:मेरा नाम|नाम है|नाम:)[ \t]+((?!है)[\p{Script=Devanagari}\p{M}]+(?:[ \t]+(?!है)[\p{Script=Devanagari}\p{M}]+){0,2})/gu],
 ['Name', /(?:\bmera naam|\bmy name is|\bname:)[ \t]+([a-z]{2,32}(?:[ \t]+(?!(?:hai|is|and|here|with|from)\b)[a-z]{2,32}){0,2})/gi],
 ['Name', /\b[Cc]ontact[ \t]+([A-Z][a-z]{1,32}[ \t]+[A-Z][a-z]{1,32})\b/g],
 ['Secret', /\b\d(?:[ -]?\d){2,9}(?=\s+(?:is\s+)?(?:your\s+|my\s+)?(?:otp|pin|passcode|cvv)\b)/gi],
 ['Secret', /\b(?:bearer|api[_ -]?key|access[_ -]?token)\b[ \t]{0,12}[:=]?[ \t]+[^\s,;]+|\b(?:api[_ -]?key|access[_ -]?token)[:=][^\s,;]+/gi],
 ['Secret', /["'](?:otp|password|pin|passcode|cvv|api_key|access_token)["']\s{0,12}:\s{0,12}["']?[^"'\s,}]+/gi],
 ['Account', /\b(?:bank\s+)?(?:a\/c|acct|account)\s{0,12}(?:number|no\.?)?\s{0,12}[:=#-]?\s{0,12}(\d(?:[ .-]?\d){5,})/gi],
 ['Phone', /(?<!\d)91[ .-]{1,3}[6-9](?:[ .-]?\d){9}(?!\d)/g]
]
const types=Object.freeze([...Object.keys(patterns),'Custom'])
function decimal(c){
 let cp=c.codePointAt(0)
 if(cp<=57)return c
 // Unicode decimal digits form contiguous runs of ten or multiples of ten.
 const n=cp
 while(/\p{Nd}/u.test(String.fromCodePoint(cp-1)))cp--
 return String((n-cp)%10)
}
function checkCard(raw){
 const digits=raw.replace(/\D/g,'')
 if(/^(\d)\1+$/.test(digits))return false
 let sum=0
 for(let i=0;i<digits.length;i++){
  let n=Number(digits[digits.length-1-i])
  if(i%2)n=n*2>9?n*2-9:n*2
  sum+=n
 }
 return sum%10===0
}
function normalize(s){
 let text='',offset=0,starts=[],ends=[]
 for(const c of s){
  const replacement=c.codePointAt(0)<128?(c==='\r'||c==='\n'||c==='\t'?' ':c):c.normalize('NFKC').replace(/\p{Cf}/gu,'').replace(/\p{Pd}/gu,'-').replace(/\p{Nd}/gu,decimal).replace(/[\r\n\t]/g,' ')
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
 const {text,starts,ends}=normalize(input),names=new Set(),hits=[],deny=new Set(['Secret',...block])
 function add(k,a,b){
  if(hits.length>=10000)throw new Error('Too many matches. Split this text into smaller parts.')
  hits.push({type:k,start:starts[a],end:ends[b-1],blocked:deny.has(k)})
 }
 for(const [k,r] of [...Object.entries(patterns),...extra]){
  for(const m of text.matchAll(r)){
   // A six-digit postal field after an address is distinct from an authentication PIN.
   // Ambiguous standalone PINs still block, including "PIN code" without postal context.
   if(r===patterns.Secret&&/^pin +code\b/i.test(m[0])&&
      /^pin +code\s{0,8}(?:is\s{1,6})?[:=-]?\s{0,8}[1-9]\d{5}\b/i.test(text.slice(m.index))&&
      /\b(?:postal +|(?:address|deliver to|ship to)\b[^;!?,]{1,100},[^;!?]{2,110})$/i.test(text.slice(Math.max(0,m.index-240),m.index)))continue
   // Keep explicit dated business references usable. A deny policy still wins.
   if(k==='Aadhaar'&&!deny.has(k)&&/^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-\d{4}$/.test(m[0])&&
      /\b(?:order|claim|reference|ticket|employee|invoice)(?: +(?:reference|number|no\.?|id))?[ :#-]{1,6}(?:ord|inv|tck|ref|emp|clm)-$/i.test(text.slice(Math.max(0,m.index-48),m.index)))continue
   if(k==='Card'&&!checkCard(m[0]))continue
   if(r===patterns.Secret && /^[.?!:]+$/.test(m[1]) && !text.slice(m.index+m[0].length).trim())continue
   if(k==='Name'&&/\b(?:branch|company|product|file|domain|project|team)\s+$/i.test(text.slice(Math.max(0,m.index-24),m.index)))continue
   if(k==='Name'&&/^I am /i.test(m[0])&&/^(?:ready|available|offline|online|waiting|interested|unable)$/i.test(m[1]))continue
   if(r===patterns.Secret && /^otp\s+(?:expired|failed|missing|delayed|invalid|pending)$/i.test(m[0])&&!/\d/.test(text))continue
   // Ignore prose about delivery and resets only without a value separator or digits.
   if(r===patterns.Secret && !/[:=\d]/.test(text) &&
      /^(?:password\s+reset\b|otp\s+(?:delivery|request)\b|pin\s+(?:this|that)\b)/i.test(m[0]))continue
   const b=m.index+m[0].length
   if(k==='Name'){
    const a=b-m[1].length
    const next=m[1].search(/ +(?:pan|ifsc|aadhaar|mobile|email|address|gstin|bank|phone|vehicle|passport|please|contact|from|and|with|is|hai|here)\b/i)
    const end=next<0?b:a+next
    if(names.size<32&&end-a>=3&&end-a<=120)names.add(text.slice(a,end))
    add(k,a,end)
    continue
   }
   if(k==='Aadhaar' && !deny.has(k) && /^91[ .-]{1,3}[6-9]/.test(m[0]))continue
   add(k,b-(m[1]||m[0]).length,b)
  }
 }
 // Repeat confirmed spellings within this input only, including later mentions
 // in a transcript. Bound the number of passes independently of message length.
 for(const name of names){
  const literal=name.replace(/[.*+?^$()|[\]\\]/g,'\\$&')
  const rx=new RegExp('(?<![\\p{L}\\p{M}\\d])'+literal+'(?![\\p{L}\\p{M}\\d])','gu')
  for(const m of text.matchAll(rx))add('Name',m.index,m.index+name.length)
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

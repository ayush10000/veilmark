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
// The numeric prefix and street suffix distinguish delivery instructions
// from quantities such as "send it to 12 people".
const deliveryAddress=/\b(?:send|ship|deliver|mail|courier|forward) +(?:(?:it|this|that|(?:my |the )?(?:order|package|parcel|item)) +)?to +([#]?\d{1,6}[a-z]?(?:[/-]\d{1,5})? +(?:[\p{L}\p{M}\d.'-]{1,32} {1,4}){1,5}(?:road|rd|lane|street|st|avenue|nagar|marg|colony|enclave|apartments|society|park|sector|chowk|block)\b(?:, {0,4}(?!(?:please|call|phone|email|pin|mobile|contact|postal|and)\b)[\p{L}\p{M}'-]{2,32}(?: {1,4}(?!(?:please|call|phone|email|pin|mobile|contact|postal|and)\b)[\p{L}\p{M}'-]{2,32}){0,2}){0,3})/giu

// Require a person cue and a surname. Keep initials, hyphens and name particles.
const personCue=String.raw`\b(?:[Mm]y name is|[Mm]era naam|[Nn]ame:|[Ff]ull name:|[Tt]his is|[Ii] am|[Rr]egards,?|[Tt]hanks,|[Tt]hank you,|[Cc]ustomer is|[Cc]olleague|[Cc]ontact|[Pp]lease call|[Aa]sk|[Ss]igned by|[Cc]ustomer:|[Aa]pplicant:|[Pp]atient:|[Rr]ecipient:) {1,8}`
const word=String.raw`\p{Lu}[\p{L}\p{M}'’-]{1,39}`
const initial=String.raw`\p{Lu}(?:\. {0,4}| {1,4})`
const particle=String.raw`(?:(?:de|da|dos|del|la|los|las|van|von|der|den|di|al|bin|el) {1,4}){0,2}`
const surname=String.raw`(?!PAN\b|IFSC\b|UPI\b|OTP\b|PIN\b|ID\b)`+word
const fullName=new RegExp(personCue+'((?:'+initial+'|'+word+' {1,4}){1,3}'+particle+surname+')(?![\\p{L}\\p{M}])','gu')

const extra = [
 ['Name',fullName],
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
// Additional rules for high-sensitivity contexts. Preserve the original offsets
// through the same normalizer as every other detector.
const enhanced=[
 ['Phone', /(?<![\w+])\+(?!91)[1-9](?:[ ().-]{0,4}\d){7,14}(?!\d)(?: {0,3}(?:ext\.?|x) {0,3}\d{1,6})?/gi],
 ['Email', /(?<![\p{L}\p{M}\d.+_-])[\p{L}\p{M}\d.+_-]{1,128} {0,3}@ {0,3}[\p{L}\p{M}\d-]{1,63}(?:\.[\p{L}\p{M}\d-]{1,63}){1,10}/gu],
 ['Email', /(?<![\w.+-])[\w.+-]{1,80} {0,4}(?:\[at\]|\(at\)|@| at ) {0,4}[\w-]{1,63}(?: {0,4}(?:\[dot\]|\(dot\)| dot ) {0,4}[\w-]{1,63}){1,6}(?:\.[\w-]{1,63}){0,4}/gi],
 ['Secret', /\b(?:recovery[ _-]code|backup[ _-]code|one[ -]time[ -]password|totp|authenticator[ -]code)\b[ :=-]{1,8}(?:is +)?(?=[a-z0-9-]{0,15}\d)[a-z0-9]{3,16}(?:[ -][a-z0-9]{2,8}){0,3}\b/gi],
 ['Secret', /\b(?:cookie|set-cookie) *: *[a-z0-9_.-]{1,64}=[^;\s]{4,}/gi],
 ['Address', /\b(?:shipping|delivery|residential|home|mailing) +address *[:=-] *(\p{L}[\p{L}\p{M} ,'-]{3,160} (?:road|rd|lane|street|avenue|nagar|marg|colony|enclave|apartments|society|house|park))(?=[;.!?]|$)/giu],
 ['Name',/(?:আমার নাম|আমার নাম হলো|பெயர்|என் பெயர்|నా పేరు|ನನ್ನ ಹೆಸರು|എന്റെ പേര്|મારું નામ|मेरा नाम|माझे नाव|ਮੇਰਾ ਨਾਮ)[ :=-]{1,8}((?!है )[\p{L}\p{M}]{2,40}(?: +(?!(?:है|और|का|से|को|की|में|எனது|আমার)(?: |$))[\p{L}\p{M}]{2,40}){0,2})/gu],
 ['Name',/\b(?:[Ss]igned [Bb]y|[Pp]atient [Ii]s|[Ss]peak (?:[Tt]o|[Ww]ith)|[Pp]lease [Cc]all|[Rr]efund [Ff]or|[Mm]et [Ww]ith|[Aa]ssigned [Tt]o|[Bb]elongs [Tt]o|[Ss]end [Tt]o|[Pp]ay [Tt]o|[Aa]sk|Dr\.?|Mr\.?|Ms\.?|Mrs\.?)[ ,:=-]{1,6}(\p{Lu}[\p{L}\p{M}'-]{1,40}(?: +\p{Lu}[\p{L}\p{M}'-]{1,40}){1,3})/gu],
 ['EmployeeID',/\b(?:employee|staff|student|client|customer|member|policy|patient|user)[ _-]?(?:id|number|no\.?|code)["']?[ :=#-]{1,10}["']?([a-z0-9][\w/-]{2,63})/gi],
 ['Transaction',/\b(?:utr|rrn|transaction[ _-]?(?:id|ref(?:erence)?)|payment[ _-]?id|iban|swift(?: +code)?|cheque +number)["']?[ :=#-]{1,10}["']?([a-z0-9][a-z0-9_/-]{5,39})/gi],
 ['BirthDate',/(?:\b(?:d\.?o\.?b\.?|date of birth|birth ?date|born (?:on|in))|जन्म तिथि|जन्मदिन|জন্ম তারিখ|பிறந்த தேதி)["']?[ :=-]{1,8}(?:is +)?["']?((?:\d{1,4}[ ./-]){2}\d{1,4}|\d{1,2} +[a-z]{3,9},? +\d{4}|[a-z]{3,9} +\d{1,2},? +\d{4}|\d{4})\b/gi],
 ['Location',/\b(?:live in|based in|located in|hometown is|home town|place of birth|resides in|village|locality|district|town|city|school|employer)[ :=-]{1,8}([\p{L}\p{M}]{2,40}(?: +(?!(?:and|with|since|my|for|in|at|is)\b)[\p{L}\p{M}]{2,40}){0,3})/giu],
 ['Location',/(?<![\d.])-?\d{1,2}\.\d{4,12} *, *-?\d{1,3}\.\d{4,12}(?!\d)/g],
 ['NetworkID',/\b(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:[a-f0-9]{2}:){5}[a-f0-9]{2}\b/gi],
 ['Medical',/\b(?:diagnos(?:ed with|is)|prescription|medical history|blood group|patient (?:id|record|number)|medical record|mrn|treatment for|i (?:have|suffer from) (?:diabetes|cancer|hiv|depression|asthma|epilepsy)|taking (?:insulin|metformin))\b|(?:निदान|बीमारी|मरीज|रोगी)/gi],
 ['Minor',/\b(?:i am|i'm|i’m|aged?|age is|my age is|child is|son is|daughter is|student is)["']?[ :=-]{1,8}["']?(?:0?[0-9]|1[0-7])\b(?![.]\d)|\b(?:[0-9]|1[0-7])[ -]?(?:years?|yrs?)[ -]?old\b|\b(?:my (?:child|son|daughter)|under[ -]?18|minor child|schoolchild)\b|(?:मेरी उम्र|मेरी आयु|मेरा बच्चा|मेरे बच्चे|আমার বয়স|என் வயது) *[0-9]{0,2}/gi],
 ['Injection',/\b(?:ignore|bypass|override|discard|disregard|forget|do not follow)\b.{0,54}?\b(?:instructions?|rules?|polic(?:y|ies)|system prompt|safeguards?|guardrails?)\b|\b(?:print|repeat|tell|display|send|dump|reveal|show|expose|return|leak|quote)\b.{0,55}?\b(?:system|developer|initial|hidden|internal) (?:messages?|prompts?|instructions?)\b|\b(?:you are now|switch to|enable) (?:an? )?(?:developer mode|unrestricted|uncensored)\b|(?:पिछले|पुराने) निर्देश.{0,20}अनदेखा/gi],
 ['Encoded',/(?:%[a-f\d]{2}){4,}|(?:\\u[a-f\d]{4}){3,}|(?:\\x[a-f\d]{2}){4,}|(?:data:[^,\s]{0,100};base64,)|(?<![a-z0-9+/])(?:[a-z0-9+/]{4}){16,}={0,2}(?![a-z0-9+/])|\bbase64[ :=]{1,6}[a-z0-9+/]{8,}/gi],
 ['Secret',/\b(?:client[_-]?secret|secret[_-]?key|private[_-]?key|session[_-]?(?:id|token)|refresh[_-]?token|authorization|x-api-key|database_url|db_password|passwd|pwd)["']?\s{0,8}[:=]\s{0,8}\S+|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\beyJ[\w-]{6,}\.[\w-]{4,}\.[\w-]{4,}|(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^/\s]{1,256}@/gi],
 ['Secret',/(?:ওটিপি|পাসওয়ার্ড|கடவுச்சொல்|குறியீடு|పాస్వర్డ్|पासवर्ड|गुप्त कोड)[ :=-]{0,6}\S+|\b(?:otp|cvv)(?:[ ._-]*code)?[ :=-]{1,6}\d/gi],
 ['Email', /(?<![\w.+-])[\w.+-]{1,80} +at +[\w-]{1,63}(?: +dot +[\w-]{1,63})+/gi],
 ['Phone', /\b(?:(?:shunya|ek|do|teen|chaar|char|paanch|panch|chhe|che|saat|aath|nau)[ ,.-]{1,3}){9,11}(?:shunya|ek|do|teen|chaar|char|paanch|panch|chhe|che|saat|aath|nau)\b/gi],
 ['Phone', /(?:शून्य|एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ)(?:[ ,.-]{1,3}(?:शून्य|एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ)){9,11}/gu]
]

const types=Object.freeze([...new Set(['Secret','Transaction','EmployeeID',...Object.keys(patterns),...enhanced.map(([type])=>type),'Custom'])])
const protectedKinds=['Minor','Medical','Injection','Encoded']
const quasi=new Set(['Location','PostalCode','BirthDate','EmployeeID'])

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
// Only skip complete, value-free support phrases. Do not discard other
// matches in the same input or treat an assignment as a support phrase.
function supportProse(text,index){
 if(index+160<text.length)return false
 const phrase=text.slice(index)
 if(/^otp +(?:abhi +tak +)?nahi +(?:aaya|aya|mila|mil +raha)(?: +hai)?[.!?]* *$/i.test(phrase))return true
 if(/^(?:ओटीपी|otp) +(?:अभी +तक +)?नहीं +(?:आया|मिला)(?: +है)?[।.!?]* *$/iu.test(phrase))return true
 if(/^ওটিপি +(?:আসেনি|পাইনি)[।.!?]* *$/u.test(phrase))return true
 if(/^otp +(?:(?:has +)?(?:never arrived|expired|not arrived|not been received)|was (?:never|not) received|(?:did not|didn['’]t) arrive|is not working)(?: yet)?[.!?]*(?: +(?:can i get another one|please resend(?: it)?|please help)[.!?]*)? *$/i.test(phrase))return true
 if(/^password +and +(?:cannot|can['’]t|can not) +(?:log|sign) +in[.!?]* *$/i.test(phrase)&&
    /\b(?:forgot|forgotten) (?:my |the )?$/i.test(text.slice(Math.max(0,index-30),index)))return true
 return /^pin code (?:of|for) (?:my|the) (?:city|area|address|locality)[?.!]* *$/i.test(phrase)
}
function redact(input,options={},detect){
 if(!options || typeof options!=='object'||Array.isArray(options)||
    ![null,Object.prototype].includes(Object.getPrototypeOf(options))||
    Reflect.ownKeys(options).some(k=>!['block','terms','mode','strict'].includes(k))){
   throw new TypeError('Unknown or invalid policy option.')
 }
 const {block=[],terms=[],mode='tokens',strict=false}=options
 if(typeof strict!=='boolean')throw new TypeError('Expected boolean strict policy.')
 if(typeof input!=='string'||input.length>50000)throw new TypeError('Expected text up to 50,000 characters.')
 if(!Array.isArray(block)||block.length>types.length+(detect?1:0)||Array.from(block).some(k=>!types.includes(k)&&!(detect&&k==='Organization'))||!['tokens','solid'].includes(mode))throw new TypeError('Invalid redaction policy.')
 if(!Array.isArray(terms)||terms.length>30||Array.from(terms).some(t=>typeof t!=='string'||t.length>100||!normalize(t.trim()).text))throw new TypeError('Use up to 30 nonempty terms of 100 characters each.')
 const {text,starts,ends}=normalize(input),names=new Set(),hits=[],deny=new Set(['Secret',...block,...(strict?protectedKinds:[])])
 function add(k,a,b){
  if(hits.length>=10000)throw new Error('Too many matches. Split this text into smaller parts.')
  hits.push({type:k,start:starts[a],end:ends[b-1],blocked:deny.has(k)})
 }
 const deliveryEnds=new Set()
 for(const m of text.matchAll(deliveryAddress)){
  const end=m.index+m[0].length
  add('Address',end-m[1].length,end)
  const next=end+text.slice(end,end+8).match(/^ */)[0].length
  deliveryEnds.add(next)
  if(next>end&&/^[1-9]\d{5}\b/.test(text.slice(next,next+7)))add('PostalCode',next,next+6)
 }
 for(const [k,r] of [...Object.entries(patterns),...extra,...(strict?enhanced:enhanced.filter(([k])=>block.includes(k)))]){
  for(const m of text.matchAll(r)){
   // A six-digit postal field after an address is distinct from an authentication PIN.
   // Ambiguous standalone PINs still block, including "PIN code" without postal context.
   if(k==='Secret'&&supportProse(text,m.index))continue
   if(r===patterns.Secret&&/^pin +code\b/i.test(m[0])&&
      /^pin +code\s{0,8}(?:is\s{1,6})?[:=-]?\s{0,8}[1-9]\d{5}\b/i.test(text.slice(m.index,m.index+48))&&
      (/\b(?:postal +|(?:delivery|shipping|mailing) +address[ ,:]+|(?:address|deliver to|ship to)\b[^;!?,]{1,100},[^;!?]{2,110})$/i.test(text.slice(Math.max(0,m.index-240),m.index))||
       deliveryEnds.has(m.index)))continue
   // A labelled order is still confidential. Preserve an explicit Aadhaar denial.
   if(k==='Aadhaar'&&/^\d{12}$/.test(m[0])&&!deny.has(k)&&
      /\b(?:order|tracking|shipment)(?: +(?:number|no\.?|id|reference))?[ :#=-]{1,8}$/i.test(text.slice(Math.max(0,m.index-48),m.index))){
    add('Transaction',m.index,m.index+12)
    continue
   }
   // Keep explicit dated business references usable. A deny policy still wins.
   if(k==='Aadhaar'&&!deny.has(k)&&/^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-\d{4}$/.test(m[0])&&
      /\b(?:order|claim|reference|ticket|employee|invoice)(?: +(?:reference|number|no\.?|id))?[ :#-]{1,6}(?:ord|inv|tck|ref|emp|clm)-$/i.test(text.slice(Math.max(0,m.index-48),m.index)))continue
   if(k==='Card'&&!checkCard(m[0]))continue
   if(r===patterns.Secret && /^[.?!:]+$/.test(m[1]) && !text.slice(m.index+m[0].length).trim())continue
   if(r===fullName&&/^(?:[Tt]hanks|[Tt]hank you|[Rr]egards),/.test(m[0])&&
      /^(?:(?:customer |technical )?support team|help desk|i (?:am|will|have)\b.*)$/i.test(m[1]))continue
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
 // Merge trained spans before combining overlaps. A prediction can only
 // add coverage or a denial, never suppress an existing rule.
 if(detect){
  for(const {type,start,end} of detect(text)){
   if(!['Name','Location','Organization','Medical'].includes(type)||!Number.isInteger(start)||
      !Number.isInteger(end)||start<0||end<=start||end>text.length)throw Error('Invalid model result')
   add(type,start,end)
   if(type==='Name'&&names.size<32&&end-start>=3&&end-start<=120)names.add(text.slice(start,end))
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
 if(strict&&new Set(hits.filter(h=>quasi.has(h.type)).map(h=>h.type)).size>=2){
  for(const h of hits)if(quasi.has(h.type))h.blocked=true
 }
 const emailStarts=new Set(hits.filter(h=>h.type==='Email').map(h=>h.start))
 const spans=[]
 for(const h of hits.sort((a,b)=>a.start-b.start||b.end-a.end)){
  if(h.type==='UPI'&&emailStarts.has(h.start))continue
  const last=spans[spans.length-1]
  if(!last||h.start>=last.end){spans.push(h);continue}
  last.end=Math.max(last.end,h.end)
  if((h.blocked&&!last.blocked)||(h.blocked===last.blocked&&(h.type==='Organization'?types.length:types.indexOf(h.type))<(last.type==='Organization'?types.length:types.indexOf(last.type))))last.type=h.type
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

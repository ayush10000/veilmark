// SPDX-License-Identifier: Apache-2.0
import {createCipheriv,createDecipheriv,randomBytes,createHmac} from 'node:crypto'
import {Failure} from './pool.mjs'

const reject=()=>{throw new Failure(403,'session_refused')}
const now=()=>Math.floor(Date.now()/1000)
const encode=value=>Buffer.from(JSON.stringify(value))

// Tickets live at the trusted backend. No user or conversation database here.
// The only reversible field is a backend-approved display name.
export function openSession(client,grant,cfg,body){
 const {subject,session,role,action,ticket,displayName,personalize}=body
 const opaque=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{16,96}$/.test(v)
 const rule=client.assistant?.roles.find(r=>r.id===role&&r.purpose===grant?.purpose)
 if(!rule||!opaque(subject)||!opaque(session)||!rule.actions.includes(action)||
    typeof personalize!=='boolean'||(personalize&&!rule.personalize)||
    (displayName!==undefined&&(!personalize||ticket!==undefined||typeof displayName!=='string'||
     !/^[\p{L}][\p{L}\p{M}]{0,29}(?:[ '-][\p{L}][\p{L}\p{M}]{0,29}){0,2}$/u.test(displayName))))reject()
 const aad=encode(['vm1',client.id,subject,session,role,grant.purpose,cfg.region,cfg.model])
 const key=client.assistant.key
 let state={exp:now()+client.assistant.ttl,salt:randomBytes(32).toString('hex'),labels:[],displayName}
 if(ticket!==undefined){
  if(typeof ticket!=='string'||!/^[A-Za-z0-9_-]{40,16000}$/.test(ticket))reject()
  try{
   const bytes=Buffer.from(ticket,'base64url')
   if(bytes.toString('base64url')!==ticket)reject()
   const dec=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
   dec.setAAD(aad)
   dec.setAuthTag(bytes.subarray(12,28))
   state=JSON.parse(Buffer.concat([dec.update(bytes.subarray(28)),dec.final()]))
  }catch{reject()}
 }
 function check(){
  if(client.disabled||now()>=state.exp||now()>=grant.exp)reject()
 }
 check()
 if(!personalize)delete state.displayName
 if(personalize&&!state.displayName)reject()
 return {
  check,
  displayName:state.displayName,
  // Keep only keyed fingerprints of detected values, never a directory
  // from which an LLM can request original phone or payment identifiers.
  relabel(text,bindings){
   const replacements=new Map()
   for(const {type,label,value} of bindings){
    const hash=createHmac('sha256',state.salt).update(encode([type,value])).digest('base64url')
    let entry=state.labels.find(x=>x.hash===hash)
    if(!entry){
     if(state.labels.length>=96)throw new Failure(413,'session_capacity')
     const n=1+state.labels.filter(x=>x.type===type).length
     entry={hash,type,label:'['+type.toUpperCase()+'_'+n+']'}
     state.labels.push(entry)
    }
    replacements.set(label,entry.label)
   }
   return text.replace(/\[[A-Z0-9_]+_\d+\]/g,label=>replacements.get(label)??reject())
  },
  finish(message){
   check()
   const iv=randomBytes(12)
   const cipher=createCipheriv('aes-256-gcm',key,iv)
   cipher.setAAD(aad)
   const data=Buffer.concat([cipher.update(encode(state)),cipher.final()])
   const ticket=Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url')
   if(ticket.length>16000)throw new Failure(413,'session_capacity')
   // The model never controls where or how many times the name is inserted.
   return {message,greeting:personalize?'Hi '+state.displayName+'!':null,ticket,expiresAt:state.exp}
  }
 }
}

const payments=new Map([
 ['settled','Your latest payment was completed.'],
 ['pending','Your latest payment is pending.'],
 ['declined','Your latest payment was declined.'],
 ['insufficient_funds','Your latest payment failed due to insufficient funds.'],
 ['none','No recent payment was found.']
])
export async function paymentStatus(lookup,context,signal){
 if(typeof lookup!=='function')throw new Failure(503,'lookup_unavailable')
 try{
  signal.throwIfAborted()
  const aborted=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error()),{once:true}))
  const result=await Promise.race([lookup({...context,signal}),aborted])
  if(!payments.has(result))throw Error()
  return payments.get(result)
 }catch{throw new Failure(signal.aborted?504:502,'lookup_failed')}
}

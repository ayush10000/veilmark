// SPDX-License-Identifier: Apache-2.0
import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
import {Failure} from './pool.mjs'
const mac=(key,data)=>createHmac('sha256',key).update(data).digest()
const matches=(key,data,tag)=>typeof tag==='string'&&/^[a-f0-9]{64}$/.test(tag)&&
 timingSafeEqual(mac(key,data),Buffer.from(tag,'hex'))
const signedBody=(claims,body)=>Buffer.concat([Buffer.from(JSON.stringify(claims)+'\n'),Buffer.from(body)])

// Only the trusted application, after checking the authorized user's permissions,
// should issue a grant. The gateway checks the exact serialized payload.
export function issueGrant({key,client,operation,purpose,region,model,body,approved,ttl=30}){
 if(approved!==true||typeof key!=='string'||!/^[!-~]{32,512}$/.test(key)||
    !Number.isInteger(ttl)||ttl<1||ttl>60||typeof body!=='string')throw Error('Grant refused')
 const exp=Math.floor(Date.now()/1000)+ttl
 const nonce=randomUUID()
 const tag=mac(key,signedBody([client,operation,purpose,region,model,exp,nonce],body)).toString('hex')
 return [purpose,exp,nonce,tag].join('.')
}

export function authorize(client,operation,cfg,header,body){
 const deny=()=>{throw new Failure(403,'permission_denied')}
 if(!client.operations.includes(operation))deny()
 if(!client.grantKey)return
 if(header?.length!==1)deny()
 const pieces=header[0].split('.')
 const [purpose,expiry,nonce,tag]=pieces
 const now=Math.floor(Date.now()/1000),exp=Number(expiry)
 if(pieces.length!==4||!client.purposes.includes(purpose)||!/^\d{10}$/.test(expiry)||
    !/^[a-f0-9-]{36}$/.test(nonce)||exp<=now||exp>now+60)deny()
 const claims=[client.id,operation,purpose,cfg.region,cfg.model,exp,nonce]
 const signingKey=operation==='decide'?client.actions.approvalKey:client.grantKey
 if(!matches(signingKey,signedBody(claims,body),tag))deny()
 for(const [id,until] of client.usedGrants)if(until<=now)client.usedGrants.delete(id)
 if(client.usedGrants.has(nonce))deny()
 if(client.usedGrants.size>=8192)throw new Failure(503,'grant_capacity')
 client.usedGrants.set(nonce,exp)
 return {purpose,exp,nonce}
}

// Send these records to an external append-only collector. Keep the final
// checkpoint separately to detect a missing tail. Each process has its own run.
export function chainAudit(key){
 const run=randomUUID()
 let previous='',sequence=0
 return event=>{
  const data={run,sequence:++sequence,previous,event}
  const tag=mac(key,JSON.stringify(data)).toString('hex')
  previous=tag
  return {...data,tag}
 }
}
export function verifyAudit(key,records,checkpoint){
 let sequence=0,previous='',run
 for(const record of records){
  const {tag,...data}=record
  run??=data.run
  if(data.run!==run||data.sequence!==++sequence||data.previous!==previous||
     !matches(key,JSON.stringify(data),tag))return false
  previous=tag
 }
 return sequence>0&&previous===checkpoint
}

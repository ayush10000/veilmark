// SPDX-License-Identifier: Apache-2.0
// Optional Node backend adapter for an existing SSO provider. Never run in a browser.
import {createLocalJWKSet,jwtVerify} from 'jose'
import {createHmac} from 'node:crypto'
import {issueGrant} from '../../proxy/controls.mjs'

export function createIssuer({issuer,audience,jwks,roles,subjectKey,grantKey,client,model,region,authorize,operation='assistant'}){
 if(!['assistant','propose','decide'].includes(operation))throw Error('Invalid operation')
 if(typeof issuer!=='string'||!issuer.startsWith('https://')||typeof audience!=='string'||!audience||
  !Array.isArray(jwks?.keys)||!jwks.keys.length||jwks.keys.some(k=>k.kty!=='RSA'||k.d)||
  typeof subjectKey!=='string'||!/^[a-f0-9]{64}$/.test(subjectKey)||subjectKey===grantKey||
  typeof authorize!=='function'||!Array.isArray(roles)||!roles.length)throw Error('Invalid issuer settings')
 const keys=createLocalJWKSet(jwks)
 const policies=structuredClone(roles)
 return async function sign(token,input){
  const {session,action,ticket,personalize=false,text}=input
  try{
   const {payload}=await jwtVerify(token,keys,{issuer,audience,algorithms:['RS256'],typ:'at+jwt',
    requiredClaims:['sub','iat','exp','roles','scope'],maxTokenAge:'15m'})
   if(typeof payload.sub!=='string'||!payload.sub||!Array.isArray(payload.roles)||
      typeof payload.scope!=='string'||!payload.scope.split(' ').includes('veilmark:'+operation))throw Error()
   const matches=policies.filter(p=>payload.roles.includes(p.claim))
   if(matches.length!==1)throw Error()
   const [{role,purpose}]=matches
   const subject=createHmac('sha256',subjectKey).update(JSON.stringify([issuer,client,payload.sub])).digest('hex')
   if(operation!=='assistant'){
    const fields=operation==='propose'?['text','tools','amountMinor','currency','discloseName']:['id','decision']
    const request={subject,session,role}
    for(const field of fields)if(Object.hasOwn(input,field))request[field]=input[field]
    const body=JSON.stringify(request)
    const approval=await authorize({...JSON.parse(body),purpose,operation})
    if(approval?.approved!==true)throw Error()
    const ttl=Math.min(30,Math.floor(payload.exp)-Math.floor(Date.now()/1000))
    return {body,grant:issueGrant({client,operation,purpose,region,model,body,ttl,key:grantKey,approved:true})}
   }
   // This callback owns account/session binding, action approval and the verified display name.
   const approval=await authorize({subject,session,action,role,purpose,personalize,ticket})
   if(approval?.approved!==true||typeof personalize!=='boolean'||!['chat','last_payment'].includes(action))throw Error()
   const body=JSON.stringify({subject,session,action,role,personalize,ticket,
    displayName:personalize&&ticket===undefined?approval.displayName:undefined,text:action==='chat'?text:undefined})
   const ttl=Math.min(30,Math.floor(payload.exp)-Math.floor(Date.now()/1000))
   return {body,grant:issueGrant({client,operation:'assistant',purpose,region,model,body,ttl,key:grantKey,approved:true})}
  }catch{throw Error('Authorization refused')}
 }
}

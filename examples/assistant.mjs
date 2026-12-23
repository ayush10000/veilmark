// SPDX-License-Identifier: Apache-2.0
// Offline Node example. Only synthetic accounts and in-process adapters.
import {randomBytes,randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createGateway} from '../proxy/server.mjs'
import {issueGrant} from '../proxy/controls.mjs'

export const config={
 provider:{url:'https://mock.invalid/v1/chat/completions',keyEnv:'PROVIDER',model:'demo',region:'in'},
 metricsKeyEnv:'METRICS',
 clients:[{
  id:'support',keyEnv:'CLIENT',operations:['assistant'],grantKeyEnv:'GRANT',purposes:['support','help'],
  assistant:{keyEnv:'VAULT',ttl:600,roles:[
   {id:'customer',purpose:'support',actions:['chat','last_payment'],personalize:true},
   {id:'guest',purpose:'help',actions:['chat'],personalize:false}
  ]}
 }]
}
export async function sandbox(options={},settings=config){
 const env=options.env??Object.fromEntries(['PROVIDER','CLIENT','GRANT','VAULT','METRICS'].map(k=>[k,randomBytes(32).toString('hex')]))
 const identity={session:randomUUID(),subject:randomUUID(),role:'customer',personalize:true}
 const server=createGateway(settings,{env,audit:()=>{},
  lookupPayment:async({subject})=>subject===identity.subject?'insufficient_funds':'none',
  send:async(_,opts)=>{
   console.log('Synthetic provider received:',JSON.parse(opts.body).messages[0].content)
   return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Select Check latest payment.'}}]})
  },...options})
 const socketPath=process.platform==='win32'?'\\\\.\\pipe\\vm-'+randomUUID():join(tmpdir(),randomUUID()+'.sock')
 server.listen(socketPath)
 await once(server,'listening')
 const issue=(body,purpose='support')=>issueGrant({body,client:'support',key:env.GRANT,
  model:'demo',region:'in',operation:'assistant',approved:true,purpose})
 const call=(data,opts={})=>new Promise((resolve,reject)=>{
  const body=JSON.stringify(data)
  const headers={authorization:'Bearer '+(opts.key??env.CLIENT)}
  if(data){
   headers['content-type']='application/json'
   headers['x-veilmark-grant']=opts.grant??issue(body,opts.purpose)
  }
  const req=request({socketPath,agent:false,path:data?'/v1/assistant':'/metrics',method:data?'POST':'GET',headers},res=>{
   let text=''
   res.setEncoding('utf8')
   res.on('data',chunk=>text+=chunk)
   res.on('end',()=>resolve({status:res.statusCode,data:data?JSON.parse(text):text}))
  })
  req.on('error',reject)
  req.end(body)
 })
 return {server,identity,call,issue,env}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {server,identity,call}=await sandbox()
 try{
  const first=await call({...identity,displayName:'Aarav Mehta',action:'chat',
   text:'My name is Aarav Mehta. Check my payment for aarav@demo. Call 9876543210.'})
  if(first.status!==200)throw Error(first.data.error.code)
  console.log(first.data.message)
  // Simulated authenticated user click. The model cannot initiate this operation.
  const second=await call({...identity,ticket:first.data.ticket,action:'last_payment'})
  if(second.status!==200)throw Error(second.data.error.code)
  console.log(second.data.greeting,second.data.message)
 }finally{server.shutdown()}
}

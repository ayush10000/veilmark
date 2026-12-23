// SPDX-License-Identifier: Apache-2.0
// Synthetic demo only. No external services, payment rails or real email.
import {createGateway,issueGrant,mcpAction} from '../proxy/gateway.mjs'
import {randomBytes,randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {request} from 'node:http'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {createInterface} from 'node:readline/promises'
import assert from 'node:assert/strict'

export const settings={
 provider:{model:'demo',keyEnv:'MODEL',url:'https://mock.invalid/v1/chat/completions',region:'in'},
 auditKeyEnv:'AUDIT',
 clients:[{id:'support',keyEnv:'CLIENT',roles:['user'],operations:['propose','decide'],
  grantKeyEnv:'GRANT',purposes:['billing','support'],
  actions:{keyEnv:'VAULT',approvalKeyEnv:'APPROVAL',planner:'provider',ttl:120,rules:[
   {role:'customer',purpose:'billing',tool:'prepare_refund',fields:{recipient:'UPI'},maxAmountMinor:50000,currency:'INR'},
   {role:'customer',purpose:'support',tool:'send_receipt',fields:{recipient:'Email'}}
  ]}}]
}
export async function actionDemo(options={},config=settings){
 const env=options.env??Object.fromEntries(['OPERATOR','OPS_SIGN','STORE','MODEL','GRANT','APPROVAL','VAULT','CLIENT','AUDIT'].map(k=>[k,randomBytes(32).toString('hex')]))
 const identity={subject:randomUUID(),session:randomUUID(),role:'customer'}
 const sent=[],executions=[],events=[]
 const server=createGateway(config,{env,audit:event=>events.push(event),
  authorizeAction:async ctx=>ctx.identity.subject===identity.subject&&ctx.identity.session===identity.session,
  tools:{
   prepare_refund:async ctx=>{executions.push(ctx);return 'completed'},
   send_receipt:mcpAction(async()=>({callTool:async call=>{
    executions.push(call)
    return {structuredContent:{status:'pending'}}
   }}),'send_receipt')
  },
  send:async(_,opts)=>{
   const input=JSON.parse(JSON.parse(opts.body).messages.at(-1).content)
   sent.push(input)
   const tool=input.tools[0].tool
   const proposal={tool,args:{recipient:tool==='send_receipt'?'[EMAIL_1]':'[UPI_1]'}}
   return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(proposal)}}]})
  },...options})
 const socketPath=process.platform==='win32'?'\\\\.\\pipe\\vm-'+randomUUID():join(tmpdir(),randomUUID()+'.sock')
 server.listen(socketPath)
 await once(server,'listening')
 const call=(operation,input,opts={})=>new Promise((resolve,reject)=>{
  const body=JSON.stringify(operation==='governance'?input:{...identity,...input})
  const grant=opts.grant??issueGrant({body,operation,purpose:opts.purpose??'billing',approved:true,
   key:opts.key??env[operation==='decide'?'APPROVAL':'GRANT'],client:opts.client??'support',model:'demo',region:'in'})
  const req=request({socketPath,agent:false,path:operation==='governance'?'/v1/governance':'/v1/actions/'+operation,method:'POST',
   headers:{authorization:'Bearer '+(opts.serviceKey??env.CLIENT),'content-type':'application/json','x-veilmark-grant':grant}
  },res=>{
   let raw=''
   res.on('data',b=>raw+=b)
   res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(raw)}))
  })
  req.on('error',reject)
  req.end(body)
 })
 return {call,server,socketPath,env,identity,sent,events,executions}
}

export const refund={text:'Prepare a refund to demo@bank. Email demo@example.org.',tools:['prepare_refund'],
 amountMinor:25000,currency:'INR'}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {call,server,sent,executions}=await actionDemo()
 try{
  const proposal=await call('propose',refund)
  assert.equal(proposal.status,200)
  assert.equal(executions.length,0)
  const {id,review}=proposal.data
  console.log('Synthetic provider received:',sent[0].text)
  console.log('Private review:',review.tool,review.args.recipient,review.amountMinor/100,review.currency)
  let decision='reject'
  if(process.argv.includes('--interactive')){
   const rl=createInterface({input:process.stdin,output:process.stdout})
   try{if(await rl.question('Type approve to run the mock action, otherwise reject: ')==='approve')decision='approve'}
   finally{rl.close()}
  }else console.log('Non-interactive demo defaults to rejection.')
  const result=await call('decide',{id,decision})
  assert.equal(result.status,200)
  assert.equal(executions.length,decision==='approve'?1:0)
  console.log('Decision:',result.data.status,'Mock executions:',executions.length)
  assert.equal((await call('decide',{id,decision:'approve'})).status,403)
  console.log('Repeat approval refused. No money moved.')
 }finally{server.shutdown()}
}

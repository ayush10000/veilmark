// SPDX-License-Identifier: Apache-2.0
// Exercise the real gateway with synthetic inputs and an in-memory provider.
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGateway} from '../proxy/server.mjs'

const env={CLIENT:randomBytes(32).toString('hex'),PROVIDER:randomBytes(32).toString('hex')}
const model='offline-demo'
const socketPath=process.platform==='win32'?'\\\\.\\pipe\\veil-'+randomUUID():join(tmpdir(),randomUUID()+'.sock')
const received=[]
const gateway=createGateway({
  provider:{url:'https://mock.invalid/v1/chat/completions',model,keyEnv:'PROVIDER'},
  clients:[{id:'demo',keyEnv:'CLIENT',roles:['user'],ml:true}]
},{
  env,audit:()=>{},
  send:async(_url,opts)=>{
    received.push(JSON.parse(opts.body).messages[0].content)
    return Response.json({choices:[{finish_reason:'stop',
      message:{role:'assistant',content:'Email demo@example.org for help.'}}]})
  }
})

function chat(content){
  return new Promise((resolve,reject)=>{
    const req=request({socketPath,path:'/v1/chat/completions',method:'POST',agent:false,
      signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.CLIENT}
    },res=>{
      let data=''
      res.setEncoding('utf8')
      res.on('data',part=>{data+=part})
      res.on('error',reject)
      res.on('end',()=>{
        try{resolve({status:res.statusCode,body:JSON.parse(data)})}catch(error){reject(error)}
      })
    })
    req.on('error',reject)
    req.end(JSON.stringify({model,messages:[{role:'user',content}]}))
  })
}

gateway.listen(socketPath)
await once(gateway,'listening')
try{
  const result=await chat('I spoke with Priya Kapoor yesterday.')
  assert.equal(result.status,200)
  const reply=result.body.choices[0].message.content
  assert.equal(reply,'Email [EMAIL_1] for help.')
  const denied=await chat('My OTP is 123456.')
  assert.equal(denied.status,403)
  assert.equal(denied.body.error.code,'input_blocked')
  assert.deepEqual(received,['I spoke with [NAME_1] yesterday.'])
  console.log('Mock provider received:',received[0])
  console.log('App received:',reply)
  console.log('OTP withheld before dispatch (HTTP 403).')
}finally{
  gateway.shutdown()
}

// SPDX-License-Identifier: Apache-2.0
import {createGateway} from '../proxy/server.mjs'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
const env={CLIENT:randomBytes(32).toString('hex'),MODEL:randomBytes(32).toString('hex')}
let calls=0
const server=createGateway({
 provider:{model:'demo',url:'https://mock.invalid/v1/chat/completions',keyEnv:'MODEL'},
 clients:[{id:'python',keyEnv:'CLIENT',operations:['chat','evaluate','document']}]
},{env,audit:()=>{},send:async(_,opts)=>{
 calls++
 assert.equal(JSON.parse(opts.body).messages[0].content,'Email [EMAIL_1].')
 return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Email reply@example.org.'}}]})
}})
const pipe=process.platform==='win32'?'\\\\.\\pipe\\vm-python-'+env.MODEL.slice(0,24):null
if(pipe)server.listen(pipe)
else server.listen(0,'127.0.0.1')
await once(server,'listening')
try{
 const python=spawn(process.env.PYTHON||'python',['tests/python-client.py',pipe||'http://127.0.0.1:'+server.address().port],
  {stdio:'inherit',env:{...process.env,VM_TEST_CLIENT:env.CLIENT}})
 const [code]=await once(python,'exit')
 assert.equal(code,0)
 assert.equal(calls,1)
}finally{server.shutdown()}

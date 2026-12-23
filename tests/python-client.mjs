// SPDX-License-Identifier: Apache-2.0
import {settings} from '../examples/actions.mjs'
import {createGateway} from '../proxy/server.mjs'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
const env={CLIENT:randomBytes(32).toString('hex'),MODEL:randomBytes(32).toString('hex')}
for(const key of ['GRANT','APPROVAL','VAULT','AUDIT','APP_KEY'])env[key]=randomBytes(32).toString('hex')
const actions=structuredClone(settings.clients[0])
actions.keyEnv='APP_KEY'
actions.actions.planner='local'
let calls=0,executions=0
const server=createGateway({
 provider:{model:'demo',region:'in',url:'https://mock.invalid/v1/chat/completions',keyEnv:'MODEL'},
 auditKeyEnv:'AUDIT',clients:[actions,{id:'python',keyEnv:'CLIENT',operations:['chat','evaluate','document']}]
},{env,audit:()=>{},authorizeAction:async()=>true,
 plan:async()=>({tool:'prepare_refund',args:{recipient:'[UPI_1]'}}),
 tools:{prepare_refund:async ctx=>{assert.equal(ctx.args.recipient,'demo@bank');executions++;return 'completed'}},
 send:async(_,opts)=>{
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
  {stdio:'inherit',env:{...process.env,VM_TEST_CLIENT:env.CLIENT,VM_APP:env.APP_KEY,VM_GRANT:env.GRANT,VM_APPROVE:env.APPROVAL}})
 const [code]=await once(python,'exit')
 assert.equal(code,0)
 assert.equal(calls,1)
 assert.equal(executions,1)
}finally{server.shutdown()}

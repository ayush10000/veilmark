// SPDX-License-Identifier: Apache-2.0
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import assert from 'node:assert/strict'
import {settings as defaults} from '../examples/actions.mjs'
import {createGateway} from '../proxy/gateway.mjs'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
const settings=structuredClone(defaults)
settings.clients.push({id:'operator',keyEnv:'OPERATOR',operations:['governance'],grantKeyEnv:'OPS_SIGN',purposes:['operations']})
const env=Object.fromEntries(['OPERATOR','OPS_SIGN','MODEL','GRANT','APPROVAL','VAULT','CLIENT','AUDIT'].map(k=>[k,randomBytes(32).toString('hex')]))
const server=createGateway(settings,{env,audit:()=>{},authorizeAction:async()=>false,tools:{prepare_refund:async()=>{},send_receipt:async()=>{}}})
try{
server.listen(0,'127.0.0.1')
await once(server,'listening')
const cliEnv={...process.env,PORT:String(server.address().port),VEILMARK_OPS_SIGN:env.OPS_SIGN,
 VEILMARK_OPERATOR_ID:'operator',VEILMARK_OPERATOR_KEY:env.OPERATOR,VEILMARK_REGION:'in',VEILMARK_MODEL:'demo'}
for(const [cmd,paused] of [['status',false],['pause',true],['status',true],['resume',false],['status',false]]){
 const {stdout}=await promisify(execFile)(process.execPath,['examples/govern.mjs',cmd],{env:cliEnv,timeout:15000})
 assert.ok(stdout.includes('paused: '+paused),cmd)
}
console.log('Operator CLI loopback passed')
}finally{server.close()}

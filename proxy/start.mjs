// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {createGateway} from './server.mjs'

const demo=process.argv.includes('--demo')
const port=Number(process.env.PORT||8787)
try{
 if(!Number.isInteger(port)||port<1||port>65535)throw Error()
 const server=demo?createGateway({
  provider:{url:'https://mock.invalid/v1/chat/completions',keyEnv:'MOCK',model:'veilmark-demo'},
  clients:[{id:'local',keyEnv:'DEMO',block:['Card']}]
 },{
  env:{MOCK:randomBytes(32).toString('hex'),DEMO:process.env.VEILMARK_DEMO_KEY},
  send:async(_url,opts)=>Response.json({choices:[{finish_reason:'stop',message:{
   role:'assistant',content:'Local mock received: '+JSON.parse(opts.body).messages.at(-1).content
  }}]})
 }):createGateway(JSON.parse(readFileSync(process.env.VEILMARK_CONFIG,'utf8').replace(/^\uFEFF/,'')))
 server.on('error',()=>{console.error('Gateway failed to listen. Check PORT.');process.exitCode=1})
 server.listen(port,'127.0.0.1',()=>console.error('Veilmark listening on 127.0.0.1:'+port+(demo?' (offline mock)':' (provider enabled)')))
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.shutdown())
}catch{
 console.error('Gateway startup refused. Check configuration and keys in docs/PROXY.md.')
 process.exitCode=1
}

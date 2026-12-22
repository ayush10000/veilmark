// SPDX-License-Identifier: Apache-2.0
// Run in an isolated CI job with a fresh test certificate. Never disable TLS verification.
import {createServer} from 'node:https'
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createGateway} from '../proxy/server.mjs'
const key=()=>randomBytes(32).toString('hex')
const env={CLIENT:key(),UPSTREAM:key()}
let calls=0
const peer=createServer({cert:readFileSync(process.env.NODE_EXTRA_CA_CERTS),key:readFileSync(process.env.TEST_TLS_KEY)},async(req,res)=>{
 let raw=''
 for await(const b of req)raw+=b
 calls++
 assert.equal(req.headers.authorization,'Bearer '+env.UPSTREAM)
 assert.equal(req.url,'/v1/chat/completions')
 assert.equal(req.headers['x-raw'],undefined)
 assert.deepEqual(JSON.parse(raw).messages,[{role:'user',content:'Refund [UPI_1].'}])
 if(calls===2){
  res.writeHead(307,{location:'/not-allowed'});res.end();return
 }
 if(calls===3){res.writeHead(503);res.end('PRIVATE');return}
 res.writeHead(200,{'Content-Type':'application/json'})
 res.end(JSON.stringify({choices:[{message:{role:'assistant',content:'Email demo@example.org'},finish_reason:'stop'}]}))
})
async function start(server){
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 return '127.0.0.1:'+server.address().port
}
const url='https://'+await start(peer)+'/v1/chat/completions'
const proxy=createGateway({provider:{url,model:'demo',keyEnv:'UPSTREAM'},clients:[{id:'test',keyEnv:'CLIENT'}]},{env})
try{
 const endpoint='http://'+await start(proxy)+'/v1/chat/completions'
 const post=content=>fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',authorization:'Bearer '+env.CLIENT,'X-Raw':'private'},
  body:JSON.stringify({model:'demo',messages:[{role:'user',content}]}),signal:AbortSignal.timeout(8000)})
 const denied=await post('OTP 456789')
 assert.equal(denied.status,403)
 assert.equal(calls,0)
 const result=await post('Refund example@bank.')
 assert.equal(result.status,200)
 assert.equal((await result.json()).choices[0].message.content,'Email [EMAIL_1]')
 for(const reason of ['redirect','upstream error']){
  const response=await post('Refund example@bank.')
  assert.equal(response.status,502,reason)
  assert.doesNotMatch(await response.text(),/PRIVATE|example@bank/)
 }
 assert.equal(calls,3)
 console.log('Loopback HTTP to TLS mock passed')
}finally{
 proxy.shutdown();peer.close()
 proxy.closeAllConnections();peer.closeAllConnections()
}

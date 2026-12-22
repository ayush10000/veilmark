// Only forwards synthetic prompts to the isolated Ollama instance on this CI runner.
import {createServer} from 'node:https'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {checkProvider} from '../examples/check-provider.mjs'
import {createGateway} from '../proxy/server.mjs'
import assert from 'node:assert/strict'
const secret=()=>randomBytes(32).toString('hex')
const env={CLIENT:secret(),PROVIDER:secret()}
const model='smollm2:135m'
let calls=0
const tls=createServer({cert:readFileSync(process.env.NODE_EXTRA_CA_CERTS),key:readFileSync(process.env.TEST_TLS_KEY)},async(req,res)=>{
 try{
  let raw=''
  for await(const b of req)raw+=b
  calls++
  const payload=JSON.parse(raw)
  assert.ok(['Say hello to [EMAIL_1].','Reply with just OK. Test recipient: [EMAIL_1].'].includes(payload.messages[0].content))
  assert.equal(payload.model,model)
  const upstream=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:raw,signal:AbortSignal.timeout(85000)})
  res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type')})
  for await(const part of upstream.body)res.write(part)
  res.end()
 }catch{res.writeHead(502);res.end()}
})
async function listen(s){
 s.listen(0,'127.0.0.1')
 await once(s,'listening')
 return '127.0.0.1:'+s.address().port+'/v1/chat/completions'
}
const gateway=createGateway({provider:{url:'https://'+await listen(tls),keyEnv:'PROVIDER',model},clients:[{id:'ci',keyEnv:'CLIENT',maxTokens:256}],timeoutMs:90000},{env})
try{
 const url='http://'+await listen(gateway)
 for(const stream of [false,true]){
  const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+env.CLIENT},body:JSON.stringify({
   model,stream,temperature:0,messages:[{role:'user',content:'Say hello to synthetic@example.org.'}]
  }),signal:AbortSignal.timeout(100000)})
  assert.equal(r.status,200)
  const result=await r.text()
  assert.ok(!result.includes('synthetic@example.org'))
  if(stream)assert.ok(result.includes('data: [DONE]'))
  else assert.ok(JSON.parse(result).choices[0].message.content)
 }
 assert.equal(calls,2)
 await checkProvider({key:env.CLIENT,model,port:gateway.address().port})
 assert.equal(calls,4)
 console.log('Ollama non-streaming and buffered streaming passed')
}finally{gateway.shutdown();tls.close();tls.closeAllConnections()}


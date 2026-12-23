// SPDX-License-Identifier: Apache-2.0
// Run against your local gateway only. The two successful calls may incur fees.
import {parseStream} from '../proxy/stream.mjs'
import {redact} from '../index.mjs'
import {request} from 'node:http'
import {pathToFileURL} from 'node:url'

export async function checkProvider({key,model,port=8787,socketPath,kind='openai'}){
 if(!/^[!-~]{32,512}$/.test(key||'')||!model||!Number.isInteger(port)||port<1||port>65535)throw Error()
 if(!['openai','anthropic','gemini'].includes(kind))throw Error()
 const probes=[[false,true],[false,false]]
 if(kind==='openai')probes.push([true,false])
 for(const [stream,blocked] of probes){
  const content=blocked?'OTP: 123456':'Say hello to synthetic@example.org.'
  await new Promise((resolve,reject)=>{
   const req=request({method:'POST',host:'127.0.0.1',port,socketPath,path:'/v1/chat/completions',
    agent:false,signal:AbortSignal.timeout(150000),
    headers:{authorization:'Bearer '+key,'content-type':'application/json'}},res=>{
    res.on('error',reject)
    let bytes=0
    const buf=[]
    res.on('data',b=>{
     bytes+=b.length
     if(bytes>524288){res.destroy(Error());return}
     buf.push(b)
    })
    res.on('end',()=>{
     try{
      const raw=Buffer.concat(buf)
      if(blocked){
       if(res.statusCode!==403||JSON.parse(raw).error?.code!=='input_blocked')throw Error()
      }else{
       if(res.statusCode!==200)throw Error()
       const text=stream?parseStream(raw).content:JSON.parse(raw).choices[0].message.content
       if(!text.trim()||redact(text).decision!=='unchanged')throw Error()
      }
      resolve()
     }catch{reject(Error())}
    })
   })
   req.on('error',reject)
   req.end(JSON.stringify({model,stream,messages:[{role:'user',content}],temperature:0,max_completion_tokens:256}))
  })
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const kind=process.env.VEILMARK_TEST_KIND||'openai'
  await checkProvider({kind,key:process.env.VEILMARK_SUPPORT_KEY,model:process.env.VEILMARK_TEST_MODEL,port:Number(process.env.PORT||8787)})
  console.log(kind==='openai'?'Gateway input block, JSON and buffered SSE checks passed.':'Gateway input block and JSON checks passed.')
 }catch{
  console.error('Gateway check failed. Verify settings, local service and audit status codes.')
  process.exitCode=1
 }
}

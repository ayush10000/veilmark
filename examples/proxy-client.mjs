// SPDX-License-Identifier: Apache-2.0
// This example targets only the loopback demo.
const key=process.env.VEILMARK_DEMO_KEY
if(!key)throw Error('Set VEILMARK_DEMO_KEY in this terminal first')
const r=await fetch('http://127.0.0.1:8787/v1/chat/completions',{
 method:'POST',
 headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
 body:JSON.stringify({model:'veilmark-demo',messages:[{role:'user',content:'Email alex@example.org about my refund.'}]}),
 signal:AbortSignal.timeout(10000)
})
if(!r.ok)throw Error('Gateway withheld response, status '+r.status)
console.log((await r.json()).choices[0].message.content)

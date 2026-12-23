// SPDX-License-Identifier: Apache-2.0
// Run beside the private gateway with dedicated operator credentials.
import {issueGrant} from '../proxy/controls.mjs'
const env=process.env
const port=Number(env.PORT||8787)
async function command(data){
 const body=JSON.stringify(data)
 const grant=issueGrant({key:env.VEILMARK_OPS_SIGN,client:env.VEILMARK_OPERATOR_ID||'operator',
  purpose:'operations',operation:'governance',approved:true,body,model:env.VEILMARK_MODEL,
  region:env.VEILMARK_REGION||'unassigned'})
 const result=await fetch('http://127.0.0.1:'+port+'/v1/governance',{method:'POST',
  redirect:'error',signal:AbortSignal.timeout(5000),body,headers:{'Content-Type':'application/json',
  Authorization:'Bearer '+env.VEILMARK_OPERATOR_KEY,'X-Veilmark-Grant':grant}})
 if(!result.ok)throw Error()
 const {instance,revision,paused,pending}=await result.json()
 return {instance,revision,paused,pending}
}
try{
 const action=process.argv[2]||'status'
 if(!['status','pause','resume'].includes(action)||!Number.isInteger(port)||port<1||port>65535||
  !env.VEILMARK_OPERATOR_KEY||!env.VEILMARK_MODEL)throw Error()
 const state=await command({command:'status'})
 console.log(action==='status'?state:await command({command:action,instance:state.instance,revision:state.revision}))
}catch{
 console.error('Operator command failed. Check instance state and credentials before retrying.')
 process.exitCode=1
}

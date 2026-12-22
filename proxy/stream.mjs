// SPDX-License-Identifier: Apache-2.0
// Never expose partial model output. Parse complete bounded UTF-8 SSE, then
// re-encode only the final inspected text using gateway-generated metadata.
export function parseStream(bytes){
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
 const fragments=[]
 let finish=null,done=false,count=0
 for(const frame of raw.replace(/\r\n?/g,'\n').split(/\n\n+/)){
  const lines=frame.split('\n').filter(l=>l&&!l.startsWith(':'))
  if(!lines.length)continue
  if(done||++count>8192||lines.some(l=>!l.startsWith('data:')))throw Error()
  const data=lines.map(l=>l.slice(5).trimStart()).join('\n').trim()
  if(data==='[DONE]'){done=true;continue}
  const event=JSON.parse(data)
  if(event.error||!Array.isArray(event.choices))throw Error()
  if(finish&&event.choices.length===0&&event.usage)continue
  if(finish||event.choices.length!==1)throw Error()
  const {index,delta,finish_reason}=event.choices[0]
  if(index!==0||!delta||typeof delta!=='object'||Array.isArray(delta)||
     Object.keys(delta).some(k=>!['role','content'].includes(k)&&delta[k]!=null)||
     (delta.role!=null&&delta.role!=='assistant'))throw Error()
  if(delta.content!=null){
   if(typeof delta.content!=='string')throw Error()
   fragments.push(delta.content)
  }
  if(finish_reason!=null){
   if(!['stop','length'].includes(finish_reason))throw Error()
   finish=finish_reason
  }
 }
 if(!finish||!done)throw Error()
 return {content:fragments.join(''),finish_reason:finish}
}
export function encodeStream({id,model,created,choices}){
 const {message,finish_reason}=choices[0]
 const frame=(delta,reason=null)=>'data: '+JSON.stringify({
  id,model,created,object:'chat.completion.chunk',choices:[{index:0,delta,finish_reason:reason}]
 })+'\n\n'
 return frame({role:'assistant',content:message.content})+frame({},finish_reason)+'data: [DONE]\n\n'
}


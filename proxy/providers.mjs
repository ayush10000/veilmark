// SPDX-License-Identifier: Apache-2.0
import {Failure} from './pool.mjs'

export function supportsEndpoint(kind,url,model){
 if(kind==='openai')return url.pathname.endsWith('/chat/completions')
 if(kind==='anthropic')return url.href==='https://api.anthropic.com/v1/messages'
 return kind==='gemini'&&/^[A-Za-z0-9._-]+$/.test(model)&&
  url.href==='https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent'
}

// Never let a caller supply a URL, headers, tools or provider-specific options.
export function upstream({kind,providerKey},body){
 const headers={'Content-Type':'application/json'}
 if(kind==='openai')return {headers:{...headers,Authorization:'Bearer '+providerKey},body}
 const {model,max_completion_tokens,temperature}=body
 const messages=body.messages.slice()
 const system=messages[0]?.role==='system'?messages.shift().content:undefined
 if(body.stream||messages.at(-1)?.role!=='user'||
    messages.some((m,i)=>m.role!==(i%2?'assistant':'user'))){
  throw new Failure(400,'unsupported_request')
 }
 if(kind==='anthropic'){
  return {headers:{...headers,'x-api-key':providerKey,'anthropic-version':'2023-06-01'},
   body:{model,messages,system,max_tokens:max_completion_tokens,temperature}}
 }
 return {headers:{...headers,'x-goog-api-key':providerKey},body:{
  systemInstruction:system?{parts:[{text:system}]}:undefined,
  contents:messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]})),
  generationConfig:{maxOutputTokens:max_completion_tokens,temperature}
 }}
}

// Accept just one complete plain-text answer. Reject mixed text/tool results.
export function nativeReply(kind,data){
 if(kind==='anthropic'){
  if(data.type!=='message'||data.role!=='assistant'||data.stop_reason!=='end_turn'||
     !Array.isArray(data.content)||data.content.length!==1||data.content[0].type!=='text')throw Error()
  return data.content[0].text
 }
 if(data.promptFeedback?.blockReason||!Array.isArray(data.candidates)||data.candidates.length!==1)throw Error()
 const {finishReason,content}=data.candidates[0]
 if(finishReason!=='STOP'||content?.role!=='model'||!Array.isArray(content.parts)||content.parts.length!==1)throw Error()
 const part=content.parts[0]
 if(Object.keys(part).some(k=>!['text','thoughtSignature'].includes(k)))throw Error()
 return part.text
}

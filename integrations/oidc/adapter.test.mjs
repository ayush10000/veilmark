// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {exportJWK,generateKeyPair,SignJWT} from 'jose'
import {createIssuer} from './adapter.mjs'
import {actionDemo,refund} from '../../examples/actions.mjs'
import {sandbox} from '../../examples/assistant.mjs'

test('SSO access token to signed assistant request',async t=>{
 const {server,env,call}=await sandbox()
 t.after(()=>server.shutdown())
 const {publicKey,privateKey}=await generateKeyPair('RS256')
 const issuer='https://issuer.invalid',audience='private-backend'
 const session=randomUUID()
 const sign=createIssuer({issuer,audience,jwks:{keys:[await exportJWK(publicKey)]},
  client:'support',model:'demo',region:'in',grantKey:env.GRANT,subjectKey:randomBytes(32).toString('hex'),
  roles:[{claim:'member',role:'customer',purpose:'support'}],
  authorize:async ctx=>({approved:ctx.session===session})})
 const token=overrides=>new SignJWT({scope:'veilmark:assistant',roles:['member'],iss:issuer,aud:audience,
  sub:'internal-test-user',exp:Math.floor(Date.now()/1000)+120,...overrides})
  .setIssuedAt().setProtectedHeader({alg:'RS256',typ:'at+jwt'}).sign(privateKey)
 const input={session,action:'last_payment'}
 const {body,grant}=await sign(await token(),input)
 assert.ok(!body.includes('internal-test-user'))
 assert.equal((await call(JSON.parse(body),{grant})).status,200)
 for(const changes of [{iss:'other'},{aud:'other'},{exp:1},{scope:''},{roles:['admin']}]){
  await assert.rejects(sign(await token(changes),input),/refused/)
 }
 await assert.rejects(sign(await token(),{...input,session:randomUUID()}),/refused/)
})

test('separate SSO scopes and signing keys for proposing and deciding',async t=>{
 const {server,env,call,executions}=await actionDemo({authorizeAction:async()=>true})
 t.after(()=>server.shutdown())
 const {publicKey,privateKey}=await generateKeyPair('RS256')
 const issuer='https://issuer.invalid',audience='support-app',session=randomUUID()
 const options={issuer,audience,jwks:{keys:[await exportJWK(publicKey)]},client:'support',
  model:'demo',region:'in',subjectKey:randomBytes(32).toString('hex'),
  roles:[{claim:'member',role:'customer',purpose:'billing'}],
  authorize:async ctx=>({approved:ctx.session===session})}
 const sign=createIssuer({...options,operation:'propose',grantKey:env.GRANT})
 const confirm=createIssuer({...options,operation:'decide',grantKey:env.APPROVAL})
 const token=op=>new SignJWT({scope:'veilmark:'+op,roles:['member'],iss:issuer,aud:audience,
  sub:'synthetic',exp:Math.floor(Date.now()/1000)+120})
  .setIssuedAt().setProtectedHeader({alg:'RS256',typ:'at+jwt'}).sign(privateKey)
 const p=await sign(await token('propose'),{session,...refund})
 const result=await call('propose',JSON.parse(p.body),{grant:p.grant})
 assert.equal(result.status,200)
 const approval={session,id:result.data.id,decision:'approve'}
 await assert.rejects(confirm(await token('propose'),approval),/refused/)
 const d=await confirm(await token('decide'),approval)
 assert.equal((await call('decide',JSON.parse(d.body),{grant:d.grant})).status,200)
 assert.equal(executions.length,1)
})

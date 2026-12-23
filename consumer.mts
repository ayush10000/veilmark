import {redactHybrid} from 'veilmark/context'
const context=redactHybrid('Example',{block:['Organization']})
if(context.decision!=='blocked') context.text.toUpperCase()
import api,{redact,type Policy} from 'veilmark'
const policy: Policy = {block:['PAN'], terms:['private']}
const out=redact('ABCDE1234F',policy)
if(out.decision!=='blocked') out.text.toUpperCase()
api.redact('hello')
// @ts-expect-error Unsupported category must fail type checking.
redact('hello',{block:['Other']})

import {redactHybrid} from 'veilmark/context'
import {redact,types} from 'veilmark'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
assert.ok(types.includes('Phone'))
assert.equal(redactHybrid('I spoke with Priya Kapoor yesterday.').text,'I spoke with [NAME_1] yesterday.')
for (const fn of [redact,require('veilmark').redact]){
 assert.equal(fn('ABCDE1234F').text,'[PAN_1]')
 assert.equal(fn('123456 is my OTP').text,null)
}
console.log('Installed ESM and CommonJS consumers passed')

import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {createRequire} from 'node:module'
import {redact} from './index.mjs'
const require=createRequire(import.meta.url)
const sandbox={}
vm.runInNewContext(readFileSync('public/veilmark.js','utf8'),sandbox)
const vectors=[
 ['123456 is my OTP',null],['OTP: 9',null],['"password":"synthetic"',null],
 ['Bearer dummy',null],['api_key=fixture',null],
 ['+91 (98765) 43210','[PHONE_1]'],['91 98765 43210','[PHONE_1]'],
 ['account number 12345678901234567890','account number [ACCOUNT_1]'],
 ['a.b+e@sub.example.org','[EMAIL_1]'],['a@demo a@bank','[UPI_1] [UPI_2]'],
 ['abc@demo.org','[EMAIL_1]'],['🙂ＡＢＣＤＥ１２３４Ｆ','🙂[PAN_1]'],
 ['१२३४ ५६७८ ९०१२','[AADHAAR_1]'],['',''],['Order #125 still pending','Order #125 still pending']
]
for(const fn of [redact,require('.').redact,sandbox.Veilmark.redact]){
 for(const [s,out] of vectors)assert.equal(fn(s).text,out,s)
}
for(const invalid of [{blocks:['PAN']},{terms:new Array(2)},{mode:'none'},{block:'PAN'},null,42,{terms:['\u200b']},{block:['foo']}])assert.throws(()=>redact('hello',invalid))
assert.equal(redact('ababa',{terms:['aba']}).text,'[CUSTOM_1]')
assert.equal(redact('a@b.com',{block:['UPI']}).decision,'masked')
assert.equal(redact('a@b.com',{terms:['a@b'],block:['Custom']}).text,null)
assert.equal(redact('hello').decision,'unchanged')
assert.equal(redact('test@demo',{terms:['test'],block:['UPI']}).text,null)
assert.throws(()=>redact('a'.repeat(10001),{terms:['a']}))
assert.equal(redact('x'.repeat(50000)).text.length,50000)
assert.equal(redact('OTP is 1234').text,null)
assert.equal(JSON.stringify(redact('OTP is 1234')).includes('1234'),false)
assert.equal(redact('a@bank').text,'[UPI_1]')
assert.equal(redact('b@bank').text,'[UPI_1]')
const separators=['',' ','-','\u200b','\u2010','.']
for(let i=0;i<1200;i++){
 const sep=separators[i%separators.length]
 const raw=['ABC','DE',String(1000+i),'F'].join(sep)
 const prefix='🙂 Ticket '+i+': '
 const r=redact(prefix+raw+'!')
 assert.equal(r.text,prefix+'[PAN_1]!')
 assert.equal(r.entities.length,1)
 assert.equal(r.entities[0].start,prefix.length)
 assert.equal(r.entities[0].end,prefix.length+raw.length)
 assert.equal(redact(raw,{block:['PAN']}).text,null)
}
console.log('Regression, package entry points, limits and 1,200 generated PAN variants passed')

for (const input of ['account'+' '.repeat(49990),'a'.repeat(49990)+'@a','9 '.repeat(25000)]) assert.ok(redact(input).decision)

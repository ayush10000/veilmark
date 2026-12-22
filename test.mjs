import assert from 'node:assert/strict'
import {redact} from './index.mjs'
const checks=[
 ['+91 98765 43210','[PHONE_1]'],['a@example.com','[EMAIL_1]'],['a@demo a@demo','[UPI_1] [UPI_1]'],
 ['OTP is 123456',null],['My name is Ravi Rao','My name is [NAME_1]'],
 ['१२३४-५६७८-९०१२','[AADHAAR_1]'],['ABCD\u200bE1234F','[PAN_1]'],
 ['🙂 ABCDE1234F','🙂 [PAN_1]'],['account no. 123456789012','account no. [ACCOUNT_1]'],
 ['DEMO0123456','[IFSC_1]'],['Mango+','[CUSTOM_1]',{terms:['Mango+']}],
 ['User@demo',null,{block:['UPI']}],['Hello','Hello'],['a@demo','████',{mode:'solid'}],
 ['Pay alex@demo',null,{terms:['alex'],block:['Custom']}]]
for(const [s,w,o] of checks)assert.equal(redact(s,o).text,w,s)
assert.throws(()=>redact('x'.repeat(50001)))
assert.throws(()=>redact('hi',{block:['Other']}))
console.log('17 checks passed')

// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import {redact} from '../index.mjs'
import {redactHybrid} from '../proxy/context.mjs'

for(const detect of [redact,redactHybrid]){
 const scan=(text,block=[])=>detect(text,{strict:true,block})
 test(detect.name+' covers names and preserves offsets',()=>{
  for(const name of ['A. Kumar','J. D. Rao','P K Menon','J.D. Rao','Ana-Maria de la Cruz',
   'Juan de los Santos','Maya van der Meer','A. D’Souza','R. K. Narayan','S K Iyer']){
   const input='\u{1f4e8} My name is '+name+'.'
   const result=scan(input)
   assert.equal(result.text,'\u{1f4e8} My name is [NAME_1].',name)
   const [span]=result.entities
   assert.equal(input.slice(span.start,span.end),name)
   assert.equal(scan(input,['Name']).text,null)
  }
  for(const [input,expected] of [
   ['Thanks, Aarav Mehta','Thanks, [NAME_1]'],['Thanks,\nRiya Sen','Thanks,\n[NAME_1]'],
   ['Please call my colleague Aditi Menon after lunch.','Please call my colleague [NAME_1] after lunch.'],
   ['The customer is Maya Rao and needs an invoice.','The customer is [NAME_1] and needs an invoice.'],
   ['My name is J. D. Rao. Ask J. D. Rao tomorrow.','My name is [NAME_1]. Ask [NAME_1] tomorrow.']
  ])assert.equal(scan(input).text,expected,input)
 })
 test(detect.name+' handles conversational delivery details and references',()=>{
  for(const [prefix,address] of [
   ['Send it to ','12 Lake Road, Pune'],['Please send this to ','7B Orchard Lane, New Delhi'],
   ['Please deliver it to ','42 Palm Street, Jaipur'],['Ship my order to ','9 Hill Road, Mumbai']
  ]){
   assert.equal(scan(prefix+address+'.').text,prefix+'[ADDRESS_1].')
   assert.equal(scan(prefix+address,['Address']).text,null)
  }
  for(const prefix of ['Tracking number: ','Order ','Order ID #']){
   const input=prefix+'123456789012'
   assert.equal(scan(input).text,prefix+'[TRANSACTION_1]')
   assert.equal(scan(input,['Aadhaar']).text,null)
   assert.equal(scan(input,['Transaction']).text,null)
  }
  assert.equal(scan('Send it to 12 Lake Road, Pune 411001.').text,'Send it to [ADDRESS_1] [POSTALCODE_1].')
  assert.equal(scan('UID 123456789012').text,'UID [AADHAAR_1]')
  assert.equal(scan('Delivery address PIN code: 560001').text,'Delivery address PIN code: [POSTALCODE_1]')
  assert.equal(scan('Send it to 12 Lake Road, Pune PIN code 411001').text,
   'Send it to [ADDRESS_1] PIN code [POSTALCODE_1]')
 })
 test(detect.name+' separates support prose from credential disclosures',()=>{
  for(const input of ['My OTP never arrived','OTP was never received','The OTP did not arrive.',
   'My OTP has expired. Can I get another one?','I forgot my password and cannot log in.',
   'My OTP has not arrived yet.','My OTP is not working.','I forgot my password and can’t sign in.',
   'Can you tell me where to find the PIN code of my city?',
   'Thanks, Support Team','Thanks, this helped.','Send it to 12 people.','The customer is waiting.']){
   assert.equal(scan(input).decision,'unchanged',input)
  }
  for(const input of ['OTP: never','My OTP is 123456','PIN code: 560001','UPI PIN code 123456',
   'password: and','My password is and','The OTP did not arrive. OTP: 123456',
   'OTP never arrived 123456','OTP has expired: 123456','OTP is not working 4321',
   'I forgot my password and cannot log in. Password: abcdef','Login PIN: 1234',
   'Delivery PIN code: 560001. My OTP is 456789','OTP never arrived. 5678 is my OTP']){
   assert.equal(scan(input).text,null,input)
  }
 })
}

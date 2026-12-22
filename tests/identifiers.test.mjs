// SPDX-License-Identifier: Apache-2.0
import {redact} from '../index.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
test('India-specific formats mask the whole value and honor policy overrides',()=>{
 for(const [kind,prefix,value] of [
  ['GSTIN','GSTIN: ','07TESTX1234A1Z5'],
  ['ABHA','Health ID ','12-3456-7890-1234'],
  ['ABHA','ABHA number: ','12345678901234'],
  ['DrivingLicence','DL: ','UK07-2011-1234567'],
  ['Vehicle','Vehicle: ','UK-7-ZA-4321'],
  ['Vehicle','Plate ','22 BH 1234 AB'],
  ['Passport','Passport ','Z7654321'],
  ['VoterID','EPIC ','ZZZ7654321'],
  ['Aadhaar','ID ','XXXX XXXX 1234'],
  ['Aadhaar','UID ','****-****-9876'],
  ['PostalCode','Postal code: ','248001'],
  ['Name','Recipient: ','Aarti Sen'],
  ['Address','Ship to: ','Flat 23, Sector 5, Noida']
 ]){
  const r=redact(prefix+value)
  assert.equal(r.text,prefix+'['+kind.toUpperCase()+'_1]',kind)
  assert.equal(redact(prefix+value,{block:[kind]}).decision,'blocked',kind)
 }
})
test('address forms preserve labels and ambiguous PINs stay blocked',()=>{
 assert.equal(redact('Name: Ria Arya PAN: TESTX2345Z').text,'Name: [NAME_1] PAN: [PAN_1]')
 assert.equal(redact('Address: Plot 31, MG Road, Bangalore PIN Code: 560001').text,
  'Address: [ADDRESS_1] PIN Code: [POSTALCODE_1]')
 assert.equal(redact('My postal PIN code is 560001').decision,'masked')
 for(const s of ['PIN 123456','PIN code: 123456','Login PIN: 1234','Pin code 9084','OTP: 483001','Postal PIN code: 248001. OTP is 123456'])
  assert.equal(redact(s).decision,'blocked',s)
 for(const s of ['Update my address','Ship to office','Invoice #42','Passport renewal pending'])
  assert.equal(redact(s).decision,'unchanged')
})

test('transcripts, spaced passports and dated order references',()=>{
 assert.equal(redact('[09:43] Ria Sen: Hi [10:00] Agent: Hello [10:12] Ria Sen: Thanks').text,
  '[09:43] [NAME_1]: Hi [10:00] Agent: Hello [10:12] [NAME_1]: Thanks')
 assert.equal(redact('Passport: Z12 34567').text,'Passport: [PASSPORT_1]')
 assert.equal(redact('Address: 15, Lotus Street, Delhi PIN: 110001').decision,'blocked')
 assert.equal(redact('[12:10] Kavya: Hi. Please ask Kavya to join.').text,
  '[12:10] [NAME_1]: Hi. Please ask [NAME_1] to join.')
 assert.equal(redact('Please ask Kavya to join.').decision,'unchanged')
 const reference='Order reference: ORD-20260101-1234'
 assert.equal(redact(reference).decision,'unchanged')
 assert.equal(redact(reference,{block:['Aadhaar']}).decision,'blocked')
 assert.equal(redact('UID 20260101-1234').decision,'masked')
})

// SPDX-License-Identifier: Apache-2.0
// Fixed development fixtures. Expected spans are labelled independently of detector output.
import {createRequire} from 'node:module'
import {redact as current} from '../index.mjs'
const redact=process.argv[2]?createRequire(import.meta.url)(process.argv[2]).redact:current
const fixtures = {
 Phone:['Call <+91 (98765) 43210>','WhatsApp <९८७६५४३२१०>','Mob: <৯৮৭৬৫৪৩২১০>', 'Tel <９８７６５４３２１０>', 'mobile <+91 98765 43210>'],
 PAN:['PAN <ABCDE1234F>','PAN <ABCD\u200bE1234F>', 'PAN: <abcde 1234 f>', 'PAN <ABCD\nE1234F>','<ＡＢＣＤＥ１２３４Ｆ>'],
 Aadhaar:['ID <1234 5678 9012>', 'Aadhaar <१२३४-५६७८-९०१२>', 'आधार <1234\n5678\n9012>', 'ID <๑๒๓๔๕๖๗๘๙๐๑๒>'],
 Account:['Account no. <123456789012>','खाता नंबर <123456789012>', 'a/c <123456789>', 'Acct: <12345678901234567890>'],
 UPI:['UPI <test.user@bank>', 'Pay <ava@demo>', 'pay <demo@okbank> now'],
 Email:['Mail <a.b+1@example.org>.','Mail <a@example.co.in>', 'Email <user @ example.org>', 'Email <test\u200b@example.org>'],
 Name:['My name is <Riya Mehta>.', 'Mera naam <ravi sharma> hai.', 'मेरा नाम <रवि शर्मा> है।', 'Name: <Ada Lovelace>', 'Contact <Ravi Mehta> tomorrow.'],
 IFSC:['Branch <DEMO0123456>', 'ifsc <demo0123456>'],
 Card:['Card <4111 1111 1111 1111>', 'Refund <5555-5555-5555-4444>'],
 Secret:['<OTP: 123456>', '<123456 is my OTP>','<Bearer sample-token>','<api_key=dummy>', '<ओटीपी १२३४५६>', '<Password: synthetic>', '<CVV 123>']
}
const negatives=['I forgot my password','Password reset instructions','How can I change my PIN?', 'PIN code 248001','Please reset my password.','OTP delivery failed','What is your refund policy?', 'Invoice ORD-11223','₹2,500 failed','Our support hours are 9 to 5','Order 123456789012','First class','PAN application pending','UPI failed','Please call me','PIN this chat','Refund expected tomorrow','I am happy','Support ticket 42','Is Aadhaar required?']
let positives=0,hits=0,exact=0,blanks=0
const missed=[],falseAlarms=[]
for(const [kind,rows] of Object.entries(fixtures)){
 let n=0
 for(const row of rows){
  const start=row.indexOf('<'),end=row.indexOf('>')-1
  const input=row.replace(/[<>]/g,'')
  const r=redact(input)
  const covered=kind==='Secret'?r.decision==='blocked':r.entities.some(e=>e.start<=start&&e.end>=end)
  if(covered)n++;else missed.push(row)
  if(kind!=='Secret'&&r.entities.some(e=>e.type===kind&&e.start===start&&e.end===end))exact++
 }
 positives+=rows.length;hits+=n;console.log(kind,n+'/'+rows.length)
}
for(const s of negatives)if(redact(s).decision!=='unchanged'){blanks++;falseAlarms.push(s)}
console.log({positives,hits,exactNonSecret:exact,negativeCount:negatives.length,falseAlarms,missed})
if(!process.argv[2]&&(hits<39||blanks>3||exact<31))process.exitCode=1

// SPDX-License-Identifier: Apache-2.0
// Development panel, deliberately small and independent of the data generator.
// Braces mark exact expected spans. Clean examples have no braces.
import {redact} from '../index.mjs'
import {redactHybrid} from '../proxy/context.mjs'
import {createHistogram} from 'node:perf_hooks'
import assert from 'node:assert/strict'

const panel=[
 'I spoke with {Name:Tanvi Desai} about a refund.',
 '{Name:Joseph Dsouza} requested a callback on Monday.',
 'The secretary at {Organization:Bloom Hospital} confirmed my slot.',
 'An email from {Name:Ankush Mathur} arrived late.',
 'We went to {Location:Jaipur} last winter.',
 'A reminder was sent by {Name:Mitali Pandey} yesterday.',
 'Can you ask {Name:Veena Bose} for clarification?',
 'My aunt {Name:Anita} accompanied him to {Organization:Unity Clinic}.',
 'Kal {Name:Manish Ghosh} ne phone kiya tha.',
 '{Name:Shruti Arora} ko call karna hai.',
 'The vendor in {Location:Bengaluru} wants a receipt.',
 'My branch moved to {Location:Surat} in July.',
 'Our new tenant {Name:Aditya Sinha} works for {Organization:Summit Labs}.',
 'The dispute was raised by {Name:Roshan Mathew}.',
 'Our client {Name:Fatima Begum} lives in {Location:Ahmedabad}.',
 'Meet {Name:Naman Chawla} at {Organization:Orchid Bank} after lunch.',
 'The files were signed by {Name:Lina Costa}.',
 'My new address is in {Location:Vadodara}.',
 'I was treated at {Organization:Seaside Hospital} for a month.',
 '{Organization:Summit University} admitted {Name:Vinay Arora}.',
 'I visited {Organization:Pearl Academy} twice.',
 'Now {Name:Elena Novak} is based in {Location:Indore}.',
 'We stayed with {Name:Raghav Saxena} over the holidays.',
 'I need advice on my {Medical:arthritis} flare.',
 'Please keep her {Medical:diabetes} notes private.',
 'Could you review his {Medical:asthma} medication?',
 'Her {Medical:anxiety} is getting worse.',
 'It was their {Medical:hypertension} test last week.',
 'The appointment is for {Name:Kabir Menon}.',
 'The reimbursement was approved by {Name:Esha Banerjee} from {Location:Guwahati}.',
 'They have an office in {Location:Coimbatore}.',
 '{Name:Zeeshan Ali} signed the form.',
 'My manager {Name:Rajan Kapur} joined {Organization:Sunshine Technologies}.',
 'I got a message from {Name:Arjun Batra} this morning.',
 'Please confirm the appointment.',
 'My Debit Card stopped working.', 'I use Mobile Banking every day.',
 'Can you move it to Saturday?', 'I am interested in Cloud Storage.',
 'We switched to Dark Mode today.', 'Please open the Help Centre.',
 'The ticket is waiting for final approval.', 'Can I contact a human agent?',
 'My team needs better customer support.', 'Is Express Shipping free?',
 'Thank you for getting back to me.', 'How do I view my Order Summary?',
 'Download the PDF from the new dashboard.', 'Where is my refund?',
 'Explain diabetes in simple terms.', 'What is the history of cancer research?',
 'Please share an asthma awareness poster.', 'Give me a general overview of arthritis.',
 'Should I choose Standard Delivery or Express Delivery?',
 'Go to Account Settings.', 'I asked the customer service team.',
 'Billing is closed for the weekend.', 'Please wait until next Friday.',
 'The API returns HTTP 503.', 'Payment Rejected', 'Hello World!',
 'Review the purchase terms.', 'Is there a Free Trial?', 'Which plan has API access?'
].map(line=>{
 let text='',previous=0
 const spans=[]
 for(const m of line.matchAll(/\{(\w+):([^}]+)\}/g)){
  text+=line.slice(previous,m.index)
  const start=text.length
  text+=m[2]
  spans.push({type:m[1],start,end:text.length})
  previous=m.index+m[0].length
 }
 return {text:text+line.slice(previous),spans}
})

function measure(scan){
 const t={documents:panel.length,spans:0,covered:0,exactTyped:0,predicted:0,
  clean:0,cleanChanged:0,medicalBlocks:0,partialAllowed:0}
 for(const {text,spans} of panel){
  const r=scan(text,{strict:true})
  t.predicted+=r.entities.length
  if(!spans.length){
   t.clean++
   if(r.decision!=='unchanged')t.cleanChanged++
  }
  if(spans.some(s=>s.type==='Medical')&&r.decision==='blocked')t.medicalBlocks++
  let missed=false
  for(const s of spans){
   t.spans++
   if(r.entities.some(e=>e.start<=s.start&&e.end>=s.end))t.covered++
   else missed=true
   if(r.entities.some(e=>e.start===s.start&&e.end===s.end&&e.type===s.type))t.exactTyped++
  }
  if(missed&&r.decision!=='blocked')t.partialAllowed++
 }
 return t
}
const baseline=measure(redact),hybrid=measure(redactHybrid)
console.log({baseline,hybrid})
assert.ok(hybrid.covered>baseline.covered&&hybrid.exactTyped>baseline.exactTyped)
assert.ok(hybrid.partialAllowed<baseline.partialAllowed)
assert.ok(hybrid.covered>=36&&hybrid.exactTyped>=36&&hybrid.cleanChanged<=2&&hybrid.medicalBlocks===5)
if(process.argv.includes('--time')){
 const hist=[createHistogram(),createHistogram()]
 for(let pass=0;pass<105;pass++){
  for(const {text} of panel)for(const i of pass%2?[0,1]:[1,0]){
   const start=performance.now()
   ;[redact,redactHybrid][i](text,{strict:true})
   if(pass>=5)hist[i].record(Math.max(1,Math.round((performance.now()-start)*1e6)))
  }
 }
 console.log(hist.map(h=>({count:h.count,medianUs:h.percentile(50)/1000,p95Us:h.percentile(95)/1000})))
}

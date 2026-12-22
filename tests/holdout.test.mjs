import test from 'node:test'
import assert from 'node:assert/strict'
import {assess} from './holdout.mjs'
test('holdout scorer reports misses and over-blocks without emitting inputs',async()=>{
 const r=await assess([
  {text:'a@example.org',expected:'masked',spans:[{start:0,end:13,type:'Email'}]},
  {text:'Orchid',expected:'masked',spans:[{start:0,end:6,type:'Name',critical:true}]},
  {text:'OTP 3456',expected:'blocked',spans:[{start:4,end:8,type:'Secret'}]},
  {text:'123456789012',expected:'unchanged',spans:[]}
 ].map(x=>JSON.stringify(x)))
 assert.equal(r.totals.partialAllowed,1)
 assert.equal(r.totals.secretMisses,0)
 assert.equal(r.metrics.cleanFlagRate,1)
 assert.equal(r.metrics.criticalRecall,0.5)
 // Only the email is exact. The secret covers the OTP label as well,
 // and the order number is a false positive.
 assert.equal(r.metrics.exactTypedPrecision,1/3)
 assert.equal(r.pass,false)
 assert.doesNotMatch(JSON.stringify(r),/Orchid|3456|example.org/)
 await assert.rejects(assess(['{}']))
 assert.equal((await assess([])).pass,false)
})

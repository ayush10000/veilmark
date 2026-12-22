// SPDX-License-Identifier: Apache-2.0
// This example stays offline. No text goes to an external provider.
import { redact } from 'veilmark'
import assert from 'node:assert/strict'

function prepareForReview(message) {
  try {
    const result = redact(message, {
      block: ['PAN', 'Aadhaar'],
      terms: ['Project Mango']
    })
    if (result.decision === 'blocked') return { status: 'withheld' }
    return { status: 'review', candidate: result.text }
  } catch {
    // Never fall back to the original input or log the rejected message.
    return { status: 'invalid' }
  }
}

const ticket = prepareForReview('Project Mango refund is late. UPI demo@bank.')
assert.deepEqual(ticket, {
  status: 'review',
  candidate: '[CUSTOM_1] refund is late. UPI [UPI_1].'
})
assert.equal(prepareForReview('PAN ABCDE1234F').status, 'withheld')
assert.equal(prepareForReview('My OTP is 123456').status, 'withheld')
assert.equal(prepareForReview('x'.repeat(50001)).status, 'invalid')
console.log(ticket.candidate) // Synthetic fixture only
console.log('Blocked and invalid inputs withheld.')

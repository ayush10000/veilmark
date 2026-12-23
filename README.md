# Veilmark

**Mask personal details in text before it leaves your app.** Veilmark is a JavaScript SDK for Node.js and modern browsers, with TypeScript declarations and zero runtime dependencies.

[Quick start](#quick-start) · [API reference](docs/API.md) · [Integration guide](docs/INTEGRATION.md) · [Benchmarks](LOAD-TEST.md) · [Contributing](CONTRIBUTING.md)

## Run the LLM proxy

Veilmark 0.6.0 includes a Node.js gateway for text Chat Completions. It accepts strings and text parts, supports JSON and buffered server-sent events (SSE), and can coordinate per-client quotas using Redis. Your backend calls Veilmark, which inspects every message, forwards a rebuilt request to a configured HTTPS provider and scans its reply. Unsupported payloads fail closed. The browser playground still runs locally and never connects to the gateway.

**Start with the [offline proxy walkthrough](docs/PROXY.md)**. It covers client keys, policy, limits, provider setup, deployment boundaries and error handling. See [container deployment](docs/PROXY.md#package-as-a-private-sidecar) for replicated backends. Read the [evaluation results](docs/EVALUATION.md) before trying a pilot.

**Use synthetic traffic while evaluating this branch.** The hybrid detector still missed parts of names or addresses in 21 unblocked synthetic documents. Replies are released only after inspection, so streaming clients wait for the complete answer. Images, audio, documents and tools are rejected.

## Local machine learning

The gateway runs two small [CPU classifiers](docs/CONTEXT.md) alongside strict rules by default. They inspect requests, replies and local inspection calls for names, places, organizations and personal health references. The trained weights ship with Veilmark. No GPU, model server or additional keys are needed. Set `"ml": false` on a client to retain the rule-only behavior. Check false positives before upgrading existing clients.

For a Node application that uses the installed package directly, choose the context entry point. The browser playground and original SDK entry point remain rules-only.

```js
import {redactHybrid} from 'veilmark/context'

const result = redactHybrid('Yesterday, Rahul Sharma visited Apollo Hospital in Dehradun.', {strict: true})
if (result.text === null) throw Error('Withheld')
// Yesterday, [NAME_1] visited [ORGANIZATION_1] in [LOCATION_1].
```

From a source checkout run `npm run check:context` to reproduce the bundled weights and `npm run evaluate:context` for a local comparison.

## Validate sensitive workflows

[Read the validation guide](docs/VALIDATION.md) for the strict rules, application grants, credential rotation, audit verification, private holdouts and file preflight. The text studio and gateway now start in strict mode. The SDK opts in with `redact(text, {strict: true})`. Strict mode can withhold additional content and flag more lookalikes. Test both policies against your workload.

- Use `POST /v1/inspect` with a scoped server key to screen retrieval, memory, tool arguments or extracted documents without contacting an LLM provider.
- Use `python intake/preflight.py file.csv` from the checkout for a local review. The optional OCR, transcription and entity models require separate setup. Native file uploads remain disabled at the chat endpoint.
- Use `npm run evaluate -- /private/holdout.jsonl` on separately labelled examples. Keep real data out of Git.

## Why Veilmark exists

A customer asks why a payment failed. Their message includes a UPI ID and a phone number. Your support team wants an AI model to classify the issue. The model needs the problem description, but it can usually do that job without those identifiers.

Veilmark gives developers a local check before the message reaches a model, log, search index or third-party tool. It recognises patterns common in Indian support conversations, including PAN, Aadhaar-style numbers, UPI handles and labelled bank accounts. No account, API key or hosted redaction service is required.

| Stage | Synthetic message |
| --- | --- |
| Original | My refund is late. UPI demo@bank. Call +91 98765 43210. |
| Masked | My refund is late. UPI [UPI_1]. Call [PHONE_1]. |
| Blocked | A detected OTP returns `text: null`. The caller must stop delivery. |

Veilmark does not automatically intercept traffic. It can miss personal data or flag ordinary text. It cannot establish consent, verify identity, erase records across services or certify compliance with India's DPDP Act.

## Quick start

### Try it in a browser

Download the repository ZIP, extract it and open **public/index.html**. Choose a sample or import a synthetic UTF-8 text file. Select a missed phrase and open **Redaction rules** to mask it. Switch to the OTP example to see export blocked. The playground processes text in this tab. Review the output before sharing.

### Run the SDK from source

Use Node.js 20 or later. No dependency installation is needed to run these examples.

```sh
git clone --branch feature/llm-proxy https://github.com/ayush10000/veilmark.git
cd veilmark
node examples/before-send.mjs
npm test
```

### Install in your own project

This release is **not published on npm**. Build a local package in the cloned repository.

```sh
npm pack
```

Copy `veilmark-0.6.0.tgz` into your application's root and run the following there.

```sh
npm install ./veilmark-0.6.0.tgz
```

Save this example as `demo.mjs` in that application and run `node demo.mjs`.

```js
import { redact } from 'veilmark'

const result = redact('My refund is late. UPI demo@bank. Call +91 98765 43210.')
if (result.decision === 'blocked') throw new Error('Withheld')
console.log(result.text) // Synthetic example only
// My refund is late. UPI [UPI_1]. Call [PHONE_1].
```

For CommonJS use `const { redact } = require('veilmark')`. For TypeScript see the [typed example](consumer.mts). For a classic browser script load [veilmark.js](public/veilmark.js) and call `Veilmark.redact(text)`.

## Choose what to block

```js
const result = redact('Project Mango received PAN ABCDE1234F', {
  terms: ['Project Mango'],
  block: ['PAN', 'Aadhaar'],
  mode: 'tokens'
})
// result.decision === 'blocked'
// result.text === null
```

Matched secrets always block. Other categories are masked unless you add them to `block`. Repeated exact matches share a placeholder within a call. No lookup table persists between calls. See [all detectors, limits and decisions](docs/API.md).

## Put it in your workflow

- **Customer support** — Mask contact details before preparing a draft reply.
- **AI summarisation** — Inspect the complete text before passing a candidate for review. See the [runnable example](examples/before-send.mjs).
- **Logs and analytics** — Prefer counts and decisions to storing free-form messages.
- **Document search** — Inspect extracted text before chunking or embedding it. The SDK cannot read PDFs, images or audio directly.

[Integration and deployment](docs/INTEGRATION.md) covers blocked requests, exceptions, browser usage and hosting the playground. Read [SECURITY.md](SECURITY.md) before integrating.

## How fast is it?

For the original 0.2.0 SDK, one local two-worker run completed all 6,000 mixed jobs at an offered 200/s. At 500/s with mixed inputs the harness dropped 43 of 15,000 jobs. These measurements include queueing and use synthetic inputs. They are not service capacity guarantees. See [the full report](LOAD-TEST.md) and [raw results](results/).

| Command | Check |
| --- | --- |
| `npm test` | Detectors, regressions, 1,200 PAN and 7,000 Unicode identifier variants, gateway and integration checks |
| `npm run load:gateway` | 1,000 local requests through the gateway and a mock provider |
| `npm run stress:gateway` | Ramp from 40 to 500 local requests/s and measure recovery |
| `npm run soak:gateway` | 12,000 local requests over five minutes |
| `npm run load:smoke` | Three-second local load check |
| `npm run load:baseline` | Mixed inputs at 200 jobs/s |
| `npm run load` | Four scenarios including the input limit |
| `npm run load:stress` | Intentional overload, may exit with a failure |
| `npm run load:soak` | Ten minutes of sustained work |

## Project status

Version 0.6.0 is an early release. Start with synthetic fixtures and evaluate it on your own workload before handling live traffic. The gateway is a pilot implementation. Deployment and data governance remain the operator’s responsibility.

Contributions with synthetic examples are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Licensed under [Apache 2.0](LICENSE).

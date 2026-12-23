# Veilmark

**Inspect text before sending it to an LLM and check the reply before returning it to your user.** Veilmark 0.6.0 is an Apache-2.0 JavaScript SDK and a self-hosted Node.js gateway. Its local detection runs on CPU without a separate model server.

[Quick start](#quick-start) | [Gateway](docs/PROXY.md) | [Infrastructure](docs/INFRASTRUCTURE.md) | [SDK](docs/API.md) | [Local ML](docs/CONTEXT.md) | [Evaluation](docs/EVALUATION.md) | [Security](SECURITY.md) | [India DPDP](docs/DPDP.md)

## Quick start

With Git and Node.js 20 or newer, run the following in a terminal. The demo requires no package installation, API keys or GPU.

```sh
git clone https://github.com/ayush10000/veilmark.git
cd veilmark
npm run demo
```

[The demo](examples/quickstart.mjs) starts a temporary gateway, sends two synthetic requests to it and exits. The local mock only receives the first request. Look for these three lines.

```text
Mock provider received: I spoke with [NAME_1] yesterday.
App received: Email [EMAIL_1] for help.
OTP withheld before dispatch (HTTP 403).
```

| What you want to do | Where to start |
| --- | --- |
| Try the browser playground | Open [public/index.html](public/index.html) from your downloaded checkout. Try a sample or import a synthetic text file. The browser uses strict rules only |
| Protect a chatbot | [Start the gateway](docs/PROXY.md#offline-trial) and point your backend at `http://127.0.0.1:8787/v1` |
| Use Veilmark inside an app | [Install the SDK](#install-in-your-own-project) or run `node examples/before-send.mjs` |
| Screen RAG, memory or tool text | [Enable local inspection](docs/VALIDATION.md#scoped-local-inspection) via `POST /v1/inspect` |
| Review a document, image or recording | [Set up offline file preflight](docs/VALIDATION.md#local-files-and-models) |
| Host the frontend | [Deploy the static playground](docs/INTEGRATION.md#host-the-playground) from `public/`. Run the gateway separately |

**Pilot status.** Use synthetic data first. In the [2,000-document benchmark](docs/EVALUATION.md), 21 unblocked documents still contained incompletely masked details. Review your own workload before enabling sensitive traffic.

## Connect an existing application

[Deployment and integration guide](docs/INFRASTRUCTURE.md) covers the Python client, native Claude and Gemini text adapters, an offline Compose demo, a Helm sidecar and policy changes without restart. Run `npm run check:config` with your gateway environment before starting the server.

To see what would be masked or blocked without calling a model, give a dedicated client the `evaluate` operation and send Chat Completions payloads to `POST /v1/evaluate`. The gateway returns a decision and counts only. An evaluation result is never permission to forward raw text.

## Try a personalized assistant

Run `npm run demo:assistant` for an offline payment-support example. The model gets masked text. A separate authorized read checks the authenticated customer's latest payment and returns a local greeting. The demo uses synthetic data and cannot move money.

The [private assistant guide](docs/ASSISTANT.md) covers encrypted session tickets, stable placeholders, role and purpose permissions, an optional SSO adapter and Prometheus/Grafana monitoring. These features are opt-in and under pilot evaluation. The standard chat route and static playground keep their existing behaviour.

## Why Veilmark exists

A customer asks why a payment failed. Their message includes a UPI ID and a phone number. Your support team wants an AI model to classify the issue. The model needs the problem description, but it can usually do that job without those identifiers.

Veilmark gives developers a local check before the message reaches a model, log, search index or third-party tool. It recognises patterns common in Indian support conversations, including PAN, Aadhaar-style numbers, UPI handles and labelled bank accounts. No account, API key or hosted redaction service is required.

| Stage | Synthetic message |
| --- | --- |
| Original | My refund is late. UPI demo@bank. Call +91 98765 43210. |
| Masked | My refund is late. UPI [UPI_1]. Call [PHONE_1]. |
| Blocked | A detected OTP returns `text: null`. The caller must stop delivery. |

## How Veilmark helps with India's DPDP Act

India's **Digital Personal Data Protection Act, 2023** requires reasonable security safeguards under section 8(5). **Rule 6(1)(a) of the final DPDP Rules, 2025** explicitly lists masking as one option. Both provisions are scheduled to take effect in May 2027 under the phased rollout.

For the refund ticket above, the model can classify the issue without seeing the customer's phone number or UPI handle. Veilmark can mask detected identifiers before dispatch and withhold a request containing a detected OTP. Only traffic you route through it is checked. Masked text can still identify someone.

[Read the India DPDP guide](docs/DPDP.md) for the rollout timeline, a local demo and a checklist covering consent, children, provider contracts, retention and breach reporting. Veilmark can miss data or flag ordinary text. It cannot certify compliance.

## Run the LLM proxy

The gateway defaults to strict rules and local machine learning for both requests and replies. It accepts text Chat Completions. Streaming clients receive buffered SSE after the full reply passes inspection. Native files, images, audio and tool calls are rejected.

1. Start with the [offline trial](docs/PROXY.md#offline-trial) to run a persistent local server.
2. For an approved provider, follow [provider setup](docs/PROXY.md#connect-an-approved-provider). Configure one HTTPS endpoint and model, then supply separate provider and client keys.
3. Send requests from your backend using the [JavaScript example](docs/PROXY.md#server-side-request). Use the gateway client key. Keep both keys out of the browser.
4. [Verify the provider](docs/PROXY.md#verify-your-approved-provider) using synthetic data. Never retry blocked or failed requests directly against the provider.

For multi-instance deployments see [private containers](docs/PROXY.md#package-as-a-private-sidecar), [shared Redis quotas](docs/PROXY.md#shared-quotas-for-multiple-replicas) and [authorization and auditing](docs/VALIDATION.md).

## Use the SDK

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

### Add local context detection in Node.js

The main `redact` entry point runs rules. For the same local classifiers used by the gateway, import the Node ESM entry point from the installed package.

```js
import {redactHybrid} from 'veilmark/context'

const result = redactHybrid('Yesterday, Rahul Sharma visited Apollo Hospital in Dehradun.', {strict: true})
if (result.text === null) throw Error('Withheld')
// Yesterday, [NAME_1] visited [ORGANIZATION_1] in [LOCATION_1].
```

The gateway applies `strict: true` and `ml: true` by default. The SDK requires explicit opt-in. See the [model guide](docs/CONTEXT.md) for training, evaluation and limitations.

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

The basic SDK blocks detected secrets and categories listed in `block`. Strict mode adds mandatory blocks for high-risk contexts. Repeated exact matches share a placeholder within a call. No lookup table persists between calls. See [all detectors, limits and decisions](docs/API.md).

## Put it in your workflow

- **Customer support** — Mask contact details before preparing a draft reply.
- **AI summarisation** — Inspect the complete text before passing a candidate for review. See the [runnable example](examples/before-send.mjs).
- **Logs and analytics** — Prefer counts and decisions to storing free-form messages.
- **Document search** — Inspect extracted text before chunking or embedding it. The SDK cannot read PDFs, images or audio directly.

[Integration and deployment](docs/INTEGRATION.md) covers blocked requests, exceptions, browser usage and hosting the playground. Read [SECURITY.md](SECURITY.md) before integrating.

## How fast is it?

In a [local 0.6 test](docs/EVALUATION.md), the gateway handled 1,200 synthetic requests at 40 requests/s. P95 was 19.2 ms after dispatch using a mock provider. Real latency depends on hardware, prompt length, queueing and provider response time. The [older SDK tests](LOAD-TEST.md) measure a different workload.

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

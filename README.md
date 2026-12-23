# Veilmark

**Veilmark is an open-source privacy and authorization gateway for AI applications.** It inspects text sent to models, checks replies and lets a backend put selected tool calls behind signed permissions and explicit approval.

[Architecture](docs/ARCHITECTURE.md) | [Action guide](docs/ACTIONS.md) | [Gateway setup](docs/PROXY.md) | [SDK](docs/API.md) | [OpenAPI](docs/openapi.yaml) | [Evaluation](docs/EVALUATION.md) | [Security](SECURITY.md)

A support team might use it to classify refund tickets. The model needs to know that a refund is late. It usually has no use for the customer's phone number or UPI ID.

| Stage | Synthetic support ticket |
| --- | --- |
| Customer message | My refund is late. UPI demo@bank. Call +91 98765 43210. |
| After masking | My refund is late. UPI [UPI_1]. Call [PHONE_1]. |

Only text your application sends through Veilmark is checked. Detection can miss details or mask ordinary text. Logs, traces and other copies created before inspection still contain the original input.

## Quick start

With Git and Node.js 20 or newer, run the offline demo. It uses a temporary gateway and a mock provider. No package installation or provider key is required.

```sh
git clone https://github.com/ayush10000/veilmark.git
cd veilmark
npm run demo
```

The [demo](examples/quickstart.mjs) masks a name before dispatch, masks an email in the reply and blocks a second request containing a one-time password. It prints the following lines and exits.

```text
Mock provider received: I spoke with [NAME_1] yesterday.
App received: Email [EMAIL_1] for help.
OTP withheld before dispatch (HTTP 403).
```

To try your own synthetic examples in a browser, open [public/index.html](public/index.html) from the downloaded repository. The playground uses local rules. It runs independently of the gateway.

## Try an action with human approval

```sh
npm run demo:actions -- --interactive
```

A synthetic provider sees `[UPI_1]` and `[EMAIL_1]`. It proposes a refund using the UPI reference. Only the private review shows the actual recipient and the amount supplied by the backend. Type `approve` to invoke the mock handler once. Any other answer rejects the proposal. No funds move. The [demo source](examples/actions.mjs) includes the policy, mock planner, review step and duplicate approval check.

To connect your own system, register trusted handlers and an authorization callback in Node. The [action guide](docs/ACTIONS.md) covers role and purpose checks, MCP, the Python client and operator controls. Standard chat cannot execute tools. Pending approvals live in process memory.

[![Signed refund request, masked model proposal, private review and one approved mock execution](docs/diagrams/refund-flow.svg)](docs/ARCHITECTURE.md)

**Review the recipient carefully.** The demo planner selects the first UPI reference even when a customer corrects it later in the message. The application must verify the intended destination. See [how the gateway handles a refund](docs/ARCHITECTURE.md) for the data flow and limits.

## Choose an integration

| Task | What to use |
| --- | --- |
| Mask a string inside a JavaScript application | [SDK](#use-the-sdk) |
| Screen a prompt and its reply | [Chat gateway](#run-the-llm-proxy) |
| Check what a policy would do without contacting an LLM | `POST /v1/evaluate` |
| Inspect extracted text before storing it in a search index or chat memory | `POST /v1/inspect` with the corresponding [source permission](docs/VALIDATION.md#scoped-local-inspection) |
| Require review before a tool runs | [Propose and decide](docs/ACTIONS.md) using separate signers |
| Look up the signed-in customer's payment status | [Private assistant example](#when-the-request-needs-an-account) with a backend read adapter |
| Extract text from files, images or audio | [Separate offline intake tools](docs/VALIDATION.md#local-files-and-models) |

## Use the SDK

Save this as `ticket.mjs` in the cloned repository and run `node ticket.mjs`.

```js
import { redact } from './index.mjs'

const ticket = 'My refund is late. UPI demo@bank. Call +91 98765 43210.'
const result = redact(ticket, { strict: true, block: ['PAN', 'Aadhaar'] })

if (result.text === null) throw new Error('Ticket withheld')
console.log(result.text) // Synthetic example only
```

The SDK returns `unchanged`, `masked` or `blocked` in `result.decision`. On a block, `result.text` is `null`. If inspection fails or throws, stop delivery. Never fall back to the original input.

### Install in your own project

Run `npm pack` in the repository. Copy the resulting archive into your application and run `npm install ./veilmark-0.6.0.tgz` there. Change the import above to `import { redact } from 'veilmark'`.

The default SDK entry point uses rules. For local classifiers in Node.js, import `redactHybrid` from `veilmark/context` and pass `{ strict: true }`. See the [SDK reference](docs/API.md), [TypeScript example](consumer.mts), [browser setup](docs/API.md#browser) and [model limitations](docs/CONTEXT.md).

## Run the LLM proxy

1. Start a persistent server using the [offline trial](docs/PROXY.md#offline-trial), or copy [proxy/example.json](proxy/example.json) outside the public directory and follow [provider setup](docs/PROXY.md#connect-an-approved-provider).
2. For a configured server, set `VEILMARK_CONFIG` and the separate provider and client secrets. Run `npm run check:config`, then `npm run proxy`. Configuration validation does not check provider credentials or connectivity.
3. Send requests from your backend to `http://127.0.0.1:8787/v1/chat/completions` using the gateway client key. Keep the provider key in the gateway. See the [server-side request](docs/PROXY.md#server-side-request).

The gateway defaults to strict rules and local classifiers. Configure one upstream model per gateway. The OpenAI-compatible adapter supports text Chat Completions and buffers streaming replies until inspection finishes. The Claude and Gemini adapters accept a narrower, non-streaming text format. Their integration tests use mocks. The chat route rejects native file uploads, images, audio and tool calls.

**To evaluate a policy before rollout**, give a dedicated client the `evaluate` operation and send the same chat body to `/v1/evaluate`. This returns a decision and counts without dispatching to a model. HTTP 200 can include `"decision": "blocked"`. Use `/v1/inspect` when you need the transformed text itself.

See [Python, provider settings, Docker Compose, Helm and policy reloads](docs/INFRASTRUCTURE.md) and the [non-streaming OpenAPI contract](docs/openapi.yaml).

## When the request needs an account

Run `npm run demo:assistant` for a synthetic payment-support conversation. The model receives masked text. A separate signed request uses the authenticated account's opaque ID to look up the latest payment status. The gateway can return a verified display name in a separate greeting.

The demo simulates authentication and payment records. To use `/v1/assistant`, your backend must verify the user, authorize the action and supply a read-only payment adapter. A phone number or UPI ID in the prompt does not establish account ownership. The example cannot move money. See [assistant setup and session limits](docs/ASSISTANT.md).

## What the tests show

In a [64-example development panel](ml/evaluate.mjs), the hybrid detector covered 36 of 42 labelled spans and changed 2 of 30 clean examples. It missed names in some sentences and masked ordinary phrases in others. This panel focuses on contextual clues. Its results are separate from the larger benchmark below.

On a [2,000-document synthetic benchmark](docs/EVALUATION.md), strict rules plus local classifiers fully covered 12,038 of 12,065 labelled sensitive spans. **21 documents passed through with at least one incomplete mask.** The detector also flagged 369 of 1,403 lookalike negatives. This dataset guided development. Test representative examples from your own workload before handling sensitive traffic.

Run `npm test` for the core suite, `npm run test:python` for the Python client and `npm run load:gateway` for a local mock-provider load test. See [security limitations](SECURITY.md) and the [India DPDP guide](docs/DPDP.md) for responsibilities that remain with the operator. Masking alone does not establish compliance.

[Contributing](CONTRIBUTING.md) | [Apache 2.0 license](LICENSE)

# Authorize AI tool calls

This is an opt-in, server-side pilot. The application supplies a verified identity, purpose and permitted tool names. The model produces a proposal. Only a second, independently signed decision can invoke an application handler. Existing chat requests cannot execute tools.

## Run the example

Use Node 20 or newer. From this checkout run `npm run demo:actions -- --interactive`. The demo prints a synthetic review for INR 250. Enter `approve` to run the local mock once, or press Enter to reject. Run `npm run demo:actions` for a non-interactive rejection check. There is no payment connector or real email account.

1. The trusted app signs a request to `POST /v1/actions/propose`. Its authenticated customer wants a refund to `demo@bank`. A separate email appears in the same message.
2. The gateway checks the signed grant, purpose, role, tool list, amount and currency. It runs the strict detector and local classifiers. The application must authorize the plan before a planner gets the screened text.
3. The planner sees the text with placeholders and the permitted tool schemas. It can propose `{"tool":"prepare_refund","args":{"recipient":"[UPI_1]"}}`. Provider mode uses a JSON text response. Local mode calls your function.
4. The gateway resolves only matching, type-checked references from this request. The app reviews the resolved arguments in its authorization callback. Pending records are encrypted in process memory.
5. The trusted backend receives a sensitive review, including resolved values. Present the exact destination, tool, amount and currency to the authenticated person in a private UI. Require a deliberate choice. Do not send this response to a model, shared channel, analytics or application logs.
6. The approval service signs `POST /v1/actions/decide` with a different key. Rejection consumes the proposal. Approval consumes it before execution, rechecks permissions and invokes only the registered handler. The caller receives a status from a fixed vocabulary.

## Wire up a backend

Start with the exported [demo settings](../examples/actions.mjs). Replace the mock provider and use independent random keys from your secret manager. The configuration contains environment variable names. An action client requires both operations, a grant key, an audit key at gateway level, user messages, strict mode and local ML. A single SDK import exposes the backend entry points after [local installation](../README.md#install-in-your-own-project).

```js
import { createGateway, mcpAction } from 'veilmark/gateway'

export function start(settings, accounts, receipts) {
  const gateway = createGateway(settings, {
    async authorizeAction({ identity, stage, review, signal }) {
      // Fail closed. Check live membership, ownership, permissions and any limits.
      return accounts.permit({ identity, stage, review, signal })
    },
    tools: {
      prepare_refund: async ({ identity, args, amountMinor, currency, idempotencyKey, signal }) =>
        accounts.prepareRefund({ identity, recipient: args.recipient,
          amountMinor, currency, idempotencyKey, signal }),
      send_receipt: mcpAction((identity, signal) =>
        receipts.connectedClientFor(identity, signal), 'send_receipt')
    }
  })
  gateway.listen(8787, '127.0.0.1')
  return gateway
}
```

Supply your own account service, consent and session checks, MCP client factory and adapters. The stock CLI has no registered business handlers. Missing handlers or authorization callbacks stop the request. Treat grant keys, the gateway client key and approval signing key as backend secrets. Hold the approval key in a service inaccessible to the planner and proposal signer. The gateway needs all verification keys. It is part of the trusted environment.

| Setting | Behaviour |
| --- | --- |
| `actions.keyEnv` | Dedicated 32-byte key encoded as 64 lowercase hex characters for the AES-256-GCM approval store |
| `actions.approvalKeyEnv` | Separate key verifying the decision and its exact serialized body |
| `actions.ttl` | Pending lifetime in seconds, 1–600 |
| `actions.planner` | `provider` uses the configured upstream. `local` requires an embedded `plan(input, signal)` callback that returns a proposal object. Keep that callback offline if local execution is required |
| `actions.rules` | Each unique role, purpose and tool combination maps exact field names to Email, UPI, Phone, Name or Transaction. An empty field map permits an argument-free handler |
| `maxAmountMinor` and `currency` | Optional paired fields. The backend supplies a positive integer in minor units and the exact currency. The gateway enforces the per-request ceiling. Cumulative budgets require a transactional backend |
| `allowName` | Off by default. All offered rules must allow it, the backend must sign an exact detected `discloseName` and the authorization callback must approve it. All occurrences of that token are revealed to the planner. Do not use this for a name also required as a tool reference |

The signed tool list may only narrow permissions. Offer up to eight compatible tools. The model cannot provide raw destinations, add fields, set an amount or select an endpoint. Inputs with a literal opening square bracket are rejected to avoid reference ambiguity. Detection errors remain possible. Validate the resolved values and their ownership independently, even when the detector assigns the expected type.

The authorization callback receives `identity` with client, subject, session, role and purpose. Return the boolean `true` only after checking the actual account. During `plan`, review the proposed tool list, planner and requested name disclosure. During `propose` and `execute`, review the resolved tool and exact arguments. Return false on stale permissions. Enforce business invariants again inside the downstream transaction.

## Sign each request

Use [the contract](openapi.yaml) and [the runnable client](../examples/actions.mjs). Sign the same text you post. The example below assumes a trusted caller has already derived identity from its session. The person cannot choose a subject, role, purpose or signing key through a chat message.

```js
import { issueGrant } from 'veilmark/gateway'

export function signProposal(identity, text, approved) {
  const body = JSON.stringify({
    subject: identity.subject, session: identity.session, role: 'customer',
    tools: ['send_receipt'], text
  })
  const grant = issueGrant({
    key: process.env.GRANT, client: 'support', operation: 'propose',
    purpose: 'support', region: 'in', model: 'demo', body, approved
  })
  return { body, grant }
}
```

Send the exact body as JSON with `Authorization: Bearer <client key>` and `X-Veilmark-Grant: <grant>`. Use matching client, region and model settings. For a decision, sign only subject, session, role, proposal ID (`id`) and `decision` (`approve` or `reject`) with operation `decide`, the same purpose and the approval key. Do not accept replacement arguments from the confirmation screen. The signer must enforce one explicit user choice for that exact proposal, including protection against forged or repeated submissions. A signature attests to a backend decision. Veilmark cannot verify that a human saw the screen.

- **SSO** — Configure the [OIDC adapter](../integrations/oidc/adapter.mjs) twice, once per operation and key. It checks the corresponding `veilmark:propose` or `veilmark:decide` scope. The approval service checks the session, current role and review evidence before signing. See [integration tests](../integrations/oidc/adapter.test.mjs).
- **Python** — Use [the client](../integrations/python/veilmark_client.py) with a separate grant callback per service. See [the synthetic signing test](../tests/python-client.py). Never expose the test's automatic approval path to users.
- **MCP** — Bind one trusted tool name per handler using `mcpAction`. The factory supplies an already authenticated client scoped to the account. The adapter passes approved arguments and an idempotency key, plus amount and currency when configured. Only `structuredContent.status` is used. [The round-trip test](../integrations/mcp/roundtrip.mjs) uses linked in-memory transports and the optional TypeScript SDK. Never let a prompt choose a server or transport.

## Administration and audit

A separate operator-only client can manage one process. Add this client entry with distinct secrets and enable `auditKeyEnv` at the gateway level.

```json
{
  "id": "operator", "keyEnv": "VEILMARK_OPERATOR_KEY",
  "operations": ["governance"], "grantKeyEnv": "VEILMARK_OPS_SIGN",
  "purposes": ["operations"]
}
```

From the same network namespace supply these two keys, `VEILMARK_MODEL`, the configured `VEILMARK_REGION` and optional `PORT`. Run `node examples/govern.mjs status`, `pause` or `resume`. A central management service can call the same signed endpoint per instance. A command requires the current instance ID and revision. A stale command returns 409. Pause or resume clears all pending approvals on that process, including when the state was already the same. A policy reload also invalidates them. These controls do not cancel work already dispatched to an external system. Process restart clears the pause state. Enforce long-lived shutdowns in your deployment or authorization service.

[Grafana](../monitoring/veilmark.json) aggregates action outcomes, queue size and paused instances from the authenticated Prometheus endpoint. The signed audit stream correlates proposals and decisions by action ID. Configure a protected append-only sink and retain independent checkpoints. Logging is best effort. The gateway cannot guarantee durable audit delivery.

## Failure and deployment boundaries

- An approval belongs to its client, subject, session, role, purpose, process and policy revision. Up to 512 pending records share a process. Expiry and restart invalidate approvals. Route both steps to the same instance. Shared Redis quotas coordinate grant replay across replicas, without replicating the approval store.
- A handler returns only `completed`, `pending`, `declined` or `not_found`. Rejections return `rejected`. Timeouts and unknown results can mean a side effect already occurred. Reconcile against the downstream system using the proposal ID. Never automatically resubmit a write. Enforce durable idempotency and duplicate business-operation checks outside the process.
- Keep all real integrations behind application authorization. Begin in a sandbox using read-only tools or simulated writes. Independent security review, representative accuracy evaluation, a real identity provider, live adapter tests, failure recovery and sustained production load validation remain operator work. See [evaluation](EVALUATION.md) and [security](../SECURITY.md).

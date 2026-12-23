# Private assistant pilot

This feature is opt-in. A trusted backend can greet an authenticated customer, keep labels consistent across requests and fetch a payment status without giving a model account access. The existing chat and inspect routes retain their original behaviour. The browser playground has no connection to this service.

## Try it with synthetic data

From a repository checkout on Node 22, run `npm run demo:assistant`. No API keys, Redis, bank or GPU are needed. The demo opens a temporary local socket, makes two calls and stops.

```text
Synthetic provider received: My name is [NAME_1]. Check my payment for [UPI_1]. Call [PHONE_1].
Select Check latest payment.
Hi Aarav Mehta! Your latest payment failed due to insufficient funds.
```

The model sees the first line. The last line comes from the signed account lookup and a local greeting. The payment result is synthetic. Never use the demo's logging, automatic grant approval or mock account checks with real users.

## Integrate the gateway

1. Start with the exported `config` in [the demo](../examples/assistant.mjs). Replace the mock URL, model and region with approved settings. Set independent secrets for PROVIDER, CLIENT, GRANT, VAULT and METRICS through a secret manager. Generate each separately with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. VAULT requires exactly 64 lowercase hex characters. The trusted app needs CLIENT and GRANT. Only gateway replicas need VAULT and PROVIDER.
2. Set `operations` to `["assistant"]` for a dedicated service client. Keep strict scanning and ML enabled. The example binds the customer role to support and the guest role to help. Guests can chat without personalization. Roles can independently allow chat, last_payment and personalization. The gateway enforces these permissions after checking a signed request. Do not put credentials, tickets or identity decisions in browser code.
3. For chat only, start the configured service using [the proxy guide](PROXY.md). For payments, embed `createGateway` in a trusted Node entry point with an application-specific read adapter. The stock CLI has no bank connector and returns 503 for a permitted lookup without an adapter.
4. Use an authenticated backend session, choose a fresh random conversation ID and approve the exact requested operation before signing. Derive the role, account subject, verified profile name and session ID on the server. Never spread untrusted input into a signed request. Render the returned greeting and message as plain text only to the same authorized user.

```js
// Example server-side signing after checking identity, purpose and action.
import {issueGrant} from '../proxy/controls.mjs'

export async function checkPayment(account, conversation, approved) {
  const body = JSON.stringify({
    subject: account.opaqueId, session: conversation.id, role: 'customer',
    action: 'last_payment', personalize: true, ticket: conversation.ticket,
    displayName: conversation.ticket ? undefined : account.verifiedName
  })
  const grant = issueGrant({
    key: process.env.GRANT, client: 'support', operation: 'assistant',
    purpose: 'support', region: 'in', model: 'demo', body, approved
  })
  const response = await fetch('http://127.0.0.1:8787/v1/assistant', {
    method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: {Authorization: 'Bearer ' + process.env.CLIENT,
      'Content-Type': 'application/json', 'X-Veilmark-Grant': grant}
  })
  if (!response.ok) throw Error('Request withheld')
  const {ticket, expiresAt, greeting, message} = await response.json()
  await conversation.saveTicket(ticket, expiresAt)
  return {greeting, message}
}
```

Match the configured model, region and client in every grant. The HTTP example assumes private loopback. Use authenticated TLS across hosts. For chat, set `action` to `chat` and add `text` before signing. The route accepts one plain text message, no stream, tools or attachments. It rejects `[` in user text to avoid ambiguous placeholders. A ticket carries label continuity only. There is no chat transcript or semantic memory. Check for disclosures split across separate requests upstream.

### Account data stays behind your application

```js
import {createGateway} from '../proxy/server.mjs'

export function start(config, accounts) {
  const server = createGateway(config, {
    async lookupPayment({client, subject, role, purpose, signal}) {
      // Your implementation must enforce tenant membership, current permissions
      // and ownership. Return only a permitted status string.
      return accounts.readOwnLastPaymentStatus({client, subject, role, purpose, signal})
    }
  })
  server.listen(8787, '127.0.0.1')
  return server
}
```

Acceptable results are `settled`, `pending`, `declined`, `insufficient_funds` and `none`. The gateway renders a fixed sentence and checks it locally. Free text, objects and unknown results fail closed. The adapter must honour cancellation and use read-only credentials. Only initiate the lookup after a verified user action. No model response, phone number, prompt or UPI handle can select the account. No transfers, refunds or arbitrary function calls are supported.

### Session lifecycle

- Use opaque subject and session identifiers of 16–96 ASCII letters, digits, underscores or hyphens. Bind conversations to the authenticated account in backend storage. Serialize updates per conversation.
- Keep the latest encrypted ticket server-side. AES-256-GCM binds it to client, subject, role, session, purpose, region and model. Session TTL is fixed at creation (30–3,600 seconds). Each call also needs a fresh single-use grant. Keep grants short and synchronize replica clocks.
- The reversible field is the verified display name, returned only as a separate greeting. The name must pass a conservative local name check. If unsupported, start an unpersonalized session. A model cannot restore values by emitting placeholders. Other detected values are tracked as keyed fingerprints up to 96 distinct labels. Detector misses can still reach a provider.
- Omit the name on subsequent calls. Setting `personalize: false` drops it from the next ticket. Expired or inconsistent state fails closed. Discard tickets at logout, role change, user request or expiry. The gateway has no ticket revocation database. Older tickets can be reused with a new grant until expiry, so enforce latest-ticket and logout checks before signing. Rotating VAULT invalidates all outstanding tickets for that client.
- For multiple replicas configure the existing [shared quota and replay store](PROXY.md) with common secrets and namespace. Never log requests, tickets, responses or auth headers. Disable retries that bypass the gateway. Treat greetings, lookup results, metrics and audit records as restricted data.

## Optional SSO integration

[The backend adapter](../integrations/oidc/adapter.mjs) verifies RS256 JWT access tokens from an existing identity provider. Install the isolated dependency with `npm ci --prefix integrations/oidc --ignore-scripts`. Run `npm run test:oidc`. The gateway image itself has no additional dependencies.

```js
import {createIssuer} from '../integrations/oidc/adapter.mjs'

const sign = createIssuer({
  issuer: 'https://issuer.example.org', audience: 'support-api',
  jwks: approvedPublicKeys, subjectKey: process.env.SUBJECT_KEY,
  client: 'support', model: 'demo', region: 'in', grantKey: process.env.GRANT,
  roles: [{claim: 'customer-group', role: 'customer', purpose: 'support'}],
  authorize: checkSessionOwnershipAndCurrentPermission
})
const {body, grant} = await sign(accessToken, {
  session: conversation.id, ticket: conversation.ticket,
  action: 'chat', text: userText, personalize: true
})
```

Supply trusted public RSA keys locally and refresh them during key rotation. Require `typ=at+jwt`, a token age of at most 15 minutes, issuer, audience, expiry, issue time, subject, `veilmark:assistant` scope and one mapped role in the roles array. SUBJECT_KEY is a separate random 32-byte lowercase hex key used to derive opaque subjects. Map these to accounts privately. The required authorization callback receives subject, session, action, role, purpose, personalize and ticket. Return `{approved:true, displayName}` only after checking ownership, current session, ticket freshness and action permissions. Send the exact returned body and grant as above. Login, MFA, token revocation and provisioning remain with your identity provider and app.

## Monitoring and verification

Set `metricsKeyEnv` to a dedicated environment variable name to enable authenticated `GET /metrics`. Use the [Prometheus scrape example](../monitoring/prometheus.yml) and import [the Grafana dashboard](../monitoring/veilmark.json) with your Prometheus data source. Counters reset on restart. Outcomes include successful calls, blocks, rate limits, rejections and errors. The histogram measures gateway time including provider calls. Matches count successful input/output scans, excluding profile checks. Aggregate data can still reveal activity patterns. Keep scrapes private.

Run `npm test`, `npm run test:oidc`, `npm run load:assistant` and `npm run soak:gateway` separately. The assistant benchmark checks 200 synthetic sessions with four chats and one read each. The soak test targets the standard chat endpoint. Neither demonstrates real-provider latency or live identity and database integration. Before production, validate with representative independent holdouts, security review, your actual IdP, staging adapters, distributed replay checks, failover and sustained target load. See [evaluation](EVALUATION.md) for known detector misses.

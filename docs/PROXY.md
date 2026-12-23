# Veilmark gateway · pilot guide

A Node 20+ service for a trusted application backend. A user types a message in your app. Your backend checks the user's identity and processing permissions, then calls Veilmark with a **server-side** client key. The proxy enforces local policy before and after a model call. The standard chat and inspect routes never restore masked values. The [optional assistant route](ASSISTANT.md) can return a separately authorized greeting and a read-only payment status.

```mermaid
flowchart TD
    A[Application backend] --> B[Authenticate and enforce quotas]
    B --> C[Inspect all messages]
    C -->|Approved| D[Fixed HTTPS model endpoint]
    D --> E[Inspect text reply]
    E -->|Approved| A
    C -->|Blocked| F[Withhold content]
    E -->|Blocked| F
```

The 0.6 gateway enables strict rules and [local context models](CONTEXT.md) for every client by default. Set `ml` to false per client for rule-only scanning. The `strict` switch is independent. See [the migration notes and authorization controls](VALIDATION.md) before upgrading. The original example config keeps grant enforcement and signed audits off for compatibility.

## Offline trial

From the repository root run `npm run demo` for an automatic offline check. For a server that stays running, use one of the two options below. Both use temporary keys and synthetic text. No external model is contacted.

### Bash

Run each command in the same terminal. The background server inherits the client key. Wait for the listening message before continuing.

```bash
export VEILMARK_DEMO_KEY="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
node proxy/start.mjs --demo &
demo_pid=$!
read -r -p "Press Enter after the gateway reports it is listening."
node examples/proxy-client.mjs
kill "$demo_pid"
unset VEILMARK_DEMO_KEY
```

### PowerShell 7

Generate a temporary key and run the mock. Keep this terminal open.

```powershell
$env:VEILMARK_DEMO_KEY = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:VEILMARK_DEMO_KEY
npm run proxy:demo
```

The displayed value is a temporary local credential. In a second terminal in the same directory set the same value privately, then run the synthetic client. Do not paste the key into chat, screenshots or source control.

```powershell
$env:VEILMARK_DEMO_KEY = Read-Host "Temporary demo key" -MaskInput
node examples/proxy-client.mjs
```

Expected output is `Local mock received: Email [EMAIL_1] about my refund.` The mock provider runs in the gateway process. Stop the PowerShell server with Ctrl+C.

## Connect an approved provider

1. Copy [the template](../proxy/example.json) outside the public directory to a protected configuration path. Set VEILMARK_CONFIG to the path. JSON fields are case sensitive.
2. For Claude or Gemini use [the native adapter settings](INFRASTRUCTURE.md#select-a-provider). For the default OpenAI-compatible adapter set the exact HTTPS URL ending in /chat/completions and one supported model. The template is illustrative. Confirm model access, cost, data use and retention before enabling it. The provider must accept max_completion_tokens and the selected JSON or SSE response mode. Redirects are rejected. Protect configuration writes and restrict outbound destinations at the network layer.
3. Inject VEILMARK_PROVIDER_KEY and VEILMARK_SUPPORT_KEY through your deployment secret manager. Use distinct high-entropy values, 32–512 printable non-space ASCII characters. Configuration contains variable names, not their values. Custom terms can themselves be sensitive.
4. Run `npm run proxy`. The service listens only on 127.0.0.1, port 8787 unless PORT is set. Place the caller or a TLS reverse proxy in the same network namespace. Keep this service private. The Vercel playground is a separate static website. It does not run the server.
5. Send synthetic traffic first. GET /healthz indicates process liveness only. GET /readyz checks a synthetic local inspection. See [dry runs and policy reloads](INFRASTRUCTURE.md). Rotate keys by updating the environment and restarting the service.

### Start the configured server

After injecting `VEILMARK_PROVIDER_KEY` and `VEILMARK_SUPPORT_KEY` into your server environment, choose your shell. Adjust the configuration path to the protected copy you created above. The commands assume a local checkout.

```bash
export VEILMARK_CONFIG="$HOME/veilmark/config.json"
npm run proxy
```

```powershell
$env:VEILMARK_CONFIG = Join-Path $HOME 'veilmark/config.json'
npm run proxy
```

Check `http://127.0.0.1:8787/healthz` for `{"status":"up"}`. This tests the process only. If startup fails, verify the JSON path, distinct keys, URL and model settings without printing secret values.

### Server-side request

```js
const key = process.env.VEILMARK_SUPPORT_KEY
if (!key) throw Error('Missing gateway key')
const reply = await fetch('http://127.0.0.1:8787/v1/chat/completions', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
  signal: AbortSignal.timeout(40000),
  body: JSON.stringify({
    model: 'gpt-4o-mini', // must match your configuration
    messages: [{ role: 'user', content: 'My UPI is demo@bank. Where is my refund?' }],
    max_completion_tokens: 128
  })
})
if (!reply.ok) throw Error('Withheld by gateway or provider')
const answer = (await reply.json()).choices[0].message.content
```

An existing client can point its base URL at http://127.0.0.1:8787/v1 if it sends only supported fields. Do not expose the gateway key in a browser. Requests carrying Origin are rejected. The backend must construct privileged roles itself. Never accept system or developer instructions directly from users.

## Contract and failure behaviour

- Chat uses POST /v1/chat/completions. Separate local-only POST /v1/inspect requires a scoped client. See the [validation guide](VALIDATION.md). UTF-8 JSON up to 128 KiB, no compression. One to 32 messages. Use a string or an array of `{"type":"text","text":"..."}` parts, with up to 64 parts across the request. Parts are concatenated exactly, so include any spaces needed. The scanner checks individual parts and the combined text. The provider receives only a flattened string. Configure client `roles` to restrict access. The sample permits `user` and `assistant`. Omitting the list permits those roles plus `system` and `developer` for compatibility. Combined length including one unit per message is capped at 50,000 UTF-16 units.
- Allowed optional fields are a boolean `stream` (default false), temperature from 0 to 2, and positive integer max_completion_tokens up to the client cap. Tools, attachments, metadata, custom provider options, alternate routes, image and audio parts are rejected. An unsupported upstream response, more than one choice, finish reason other than `stop` (including truncated `length` replies), non-text content or a response over 256 KiB is withheld.
- Worker threads inspect complete messages. Identical matches within the request share labels. The reply has a separate label map. Additional checks test adjacent masked message boundaries joined directly or with a space. Encoded, paraphrased or arbitrarily fragmented data may still pass. Labels can occur naturally in untrusted input. Do not use them for authorisation or re-identification.
- 400/413/415 indicate invalid or unsupported input. 401 indicates failed authentication. 403 means the input or reply was blocked. For an output block the provider has already received the inspected input. 429 indicates per-client limits. 502/503/504 indicate provider failure, service capacity or timeout. Never retry the uninspected input directly. A timeout can occur after the provider incurs cost.
- Responses have a gateway-generated request ID. Standard output receives JSON metadata with client alias, status, duration, event ID and available category counts. No request bodies, provider error text or credentials are intentionally logged. Retention and access controls for metadata belong to the operator. Logging is best effort, not a durable audit trail.

## Capacity and controls

Each client has an independent fixed 60-second window, concurrency limit, output cap, custom terms and block list. Default limits are 60 attempts/min, two concurrent operations and 512 output tokens. Per-instance defaults are 16 active requests, two inspection workers, 32 waiting inspections, 2.5 s inspection timeout and 30 s upstream deadline. Local counters reset on restart. For shared limits, configure the optional store below. The client key identifies a calling application, not an end user.

Before any live pilot, use a private test environment and assess a representative holdout set. Set approved destinations, identity and purpose checks, a retention policy, request and cost budgets, log access and an incident procedure. Keep actual model credentials away from frontends. For multiple replicas use the same shared quotas and collect central metrics. Run a soak test, exercise cancellation and failover and review the deployed integration independently. Use synthetic fixtures for CI.

## Buffered SSE

Set `stream: true` and use an SSE reader after checking HTTP status. The provider must send UTF-8 data events with a single text choice, a stop event and `[DONE]`. The gateway buffers up to 256 KiB and 8,192 events, reconstructs the assistant text, inspects it and emits one sanitized content event, a finish event and `[DONE]`. This adds the full generation time to first output. Set the client's timeout accordingly. A late secret withholds the entire response. Blocked or invalid streams return an ordinary JSON error before any text. Provider IDs, usage, tools and other metadata are never relayed.

## Shared quotas for multiple replicas

Add this property at the top level of the JSON configuration alongside `provider` and `clients`.

```json
{
  "sharedQuota": {
    "url": "https://your-redis-rest-host.example/",
    "keyEnv": "VEILMARK_QUOTA_KEY",
    "namespace": "support_staging"
  }
}
```

Use a Redis REST service accepting JSON command arrays over HTTPS with bearer authentication, numeric `{"result":0}` style responses and support for `EVAL` and `ZREM`. A native redis:// socket requires a separate REST adapter. Keep the quota token separate from provider and client keys. Limit access to the namespace. Use the same namespace, aliases, limits and policies on each replica. Separate environments must have distinct namespaces.

Each replica still enforces local limits. After schema validation, an atomic Redis operation applies a fixed 60-second request window and concurrent leases per client. It uses server time and releases the lease after processing. Abandoned leases expire after the provider deadline plus 15 seconds. Shared denials return 429 with Retry-After. An unavailable quota store or invalid reply returns 503 before inference. Failed release sets `releaseFailed` in the audit event. Only aliases, lease IDs, optional grant nonces, commands and limits go to the store. Keep aliases free of personal information.

The shared store does not provide global spend control, user authentication, automatic failover or a global ceiling across different clients. Test replica restarts, eviction, delayed releases and store outages in staging. Use a dedicated, monitored store with eviction disabled for these keys.

## Verify your approved provider

Run a private gateway using the template, a test account, a model accepting temperature zero, a token cap of at least 256 and a budget for two short calls. In another terminal set `VEILMARK_SUPPORT_KEY` securely to its client key and `VEILMARK_TEST_MODEL` to its configured model. Set `PORT` if different from 8787. Then run `node examples/check-provider.mjs`. Set `VEILMARK_TEST_KIND` to `anthropic` or `gemini` for native text providers. These run the OTP and JSON probes only, with one potentially billable request. For the default OpenAI-compatible setting, the probe contacts only your local gateway and requests one OTP block followed by JSON and buffered SSE using synthetic data. Two requests can incur provider charges. The probe prints no replies. Confirm the provider received two masked prompts through an approved test capture. Success alone cannot prove provider retention, billing or downstream handling.

## Package as a private sidecar

Run `docker build --pull -t veilmark:0.6.0 .` in the checkout. The image runs as the Node user and includes only the runtime, entry files, weights, checksum and license. The allowlist in `.dockerignore` excludes your configuration. The container test runs with a read-only filesystem, no external network, dropped capabilities and no published ports. It mounts the probe from the checkout for the test. Nothing is published to a registry.

For a replicated deployment, run one gateway alongside each application in a shared pod network namespace. Your backend calls `http://127.0.0.1:8787/v1/chat/completions` within its pod. Keep the loopback binding. Separate containers on a default bridge have separate loopback interfaces and cannot use this address to reach each other.

1. Mirror and pin a reviewed base image and built image digest. Scan the image, run as a non-root user, set memory and CPU limits and drop Linux capabilities.
2. Mount protected JSON read-only, set `VEILMARK_CONFIG` to its absolute in-container path and inject credentials through your orchestration platform. Only the gateway should receive model and quota credentials.
3. Configure identical shared quotas across replicas, restrict outbound destinations to the provider and quota service and protect the application ingress. Account for workloads that share network privileges within a pod.
4. Use a loopback exec probe for `/healthz`. It checks process liveness only. Gate traffic on separate staging checks for model and quota availability. Drain requests during rollout and allow time for the upstream deadline, output inspection and quota release.
5. Verify two replicas share the same client budget before scaling further. Simulate a store outage in staging, confirm new calls fail with 503 and test recovery without bypassing the gateway.

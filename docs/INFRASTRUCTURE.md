# Add Veilmark to an existing backend

Use the server in a private network namespace next to the application. The browser playground is separate. Never put provider, gateway or grant keys in a frontend.

The [OpenAPI 3.1 contract](openapi.yaml) describes the seven non-streaming JSON operations for backend client generation. Use a request hook that signs the actual serialized bytes for grant-enabled clients. Review generated clients for timeouts, redirects, retries and logging. The contract covers plain strings. The runtime additionally accepts text arrays on chat and evaluation, and enforces UTF-16 and byte budgets.

## Start without a provider

- Node 20+ from the checkout — `npm run demo:assistant`.
- Docker Compose — `docker compose run --rm --build demo`. Building needs access to base images and package repositories. The demo container runs with networking off, opens a temporary Unix socket, prints synthetic results and exits.

## Evaluate before forwarding

Start with [proxy/example.json](../proxy/example.json). Give a dedicated evaluation client `"operations":["evaluate"]`. Configure a separate production client later. Load distinct keys as in the [gateway guide](PROXY.md). The server validates provider configuration even when evaluating locally. Set `VEILMARK_CONFIG`, run `npm run check:config`, then `npm run proxy`. The configuration check reads keys and settings without opening sockets or testing provider credentials.

Send the normal Chat Completions JSON to `POST /v1/evaluate` with the client's Bearer key. Use the same model and role allowlist as your target deployment. For signed clients use `evaluate` as the grant operation. The gateway runs the request scanner, including cross-message checks, without calling the LLM. Shared quota and audit integrations still operate. Neither original nor transformed text is returned.

| HTTP 200 decision | Meaning |
| --- | --- |
| `masked` | The scanner would replace detected spans. Example response `{"decision":"masked","counts":{"Email":1}}` |
| `blocked` | The scanner would withhold the request. Counts are empty on early denial. |
| `unchanged` | No match. This is not proof that the text contains no private data. |

Errors, including exhausted quotas and scanner failures, remain non-200 responses. This endpoint never approves sending the original. It evaluates privacy policy only, without validating provider-specific capabilities or inspecting a model reply. Use a representative labelled dataset to assess misses and overblocking separately. See [holdout scoring](VALIDATION.md#evaluate-a-private-holdout).

## Python 3.10+ client

From the repository root, set the server-side environment variables and enable `["chat","document","evaluate"]` for the example client in a private test environment. Use only the operations actually needed in production.

```python
import os
from integrations.python.veilmark_client import Veilmark, GatewayError

vm = Veilmark("http://127.0.0.1:8787", os.environ["VEILMARK_SUPPORT_KEY"],
              os.environ["VEILMARK_MODEL"])
try:
    decision = vm.evaluate("Send the receipt to demo@example.org.")
    sanitized = vm.inspect("Contact demo@example.org.", source="document")
    answer = vm.chat("Summarize this request for demo@example.org.")
except GatewayError as error:
    # Stop delivery. Never retry with the original prompt outside Veilmark.
    raise RuntimeError(f"Gateway stopped request ({error.status})") from None
```

`chat` can incur provider charges. The client takes one text turn, does not follow redirects or use environment proxies and performs no automatic retries. Pass a trusted `grant(operation, raw_bytes)` callback if the client requires a grant. For a RAG pipeline, run `inspect` on each chunk before embedding or indexing, and send only the returned string onward. Check metadata separately. Use `source="rag"` with the matching operation for retrieved passages. Framework tracing may record the original input before this code runs.

## Select a provider

Use one provider per gateway. The application continues to send `POST /v1/chat/completions`. Keep the provider key in the gateway. Do not put keys in URLs.

| provider.kind | provider.url | Supported output |
| --- | --- | --- |
| `openai` (default) | Approved HTTPS endpoint ending in `/chat/completions` | Single text answer or inspected, buffered SSE |
| `anthropic` | `https://api.anthropic.com/v1/messages` | Single text block, `end_turn` |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/models/MODEL:generateContent` | Single model text part, `STOP` |

Replace MODEL with exactly the configured model identifier. Set `provider.keyEnv` to the relevant environment variable name. The native adapters accept an optional initial system instruction followed by alternating user and assistant turns ending with a user. The role allowlist still applies. Streaming, tool use, multimodal messages, partial responses, thinking blocks and multiple candidates are unsupported. Unsupported responses are withheld. Model-specific options and token limits vary. Verify against your account in staging with synthetic data. The [Claude Messages reference](https://platform.claude.com/docs/en/api/messages/create) and [Gemini generateContent reference](https://ai.google.dev/api/generate-content) describe the upstream formats.

## Change policy without restarting

Set `VEILMARK_POLICY_FILE` to a protected UTF-8 JSON file before startup. An example overlay for the supplied support client follows.

```json
[{"id":"support","block":["Email"],"terms":["Orchid Research"]}]
```

Replace the file atomically, then send SIGHUP to the running Node process on Unix. In embedded deployments call `server.applyPolicy(snapshot)`. Protect file writes and process control. There is no network administration endpoint. Each snapshot adds to the original configured rules. Removing a client from the snapshot resets it to its base policy. An empty array clears overlays. These changes cannot turn off strict mode or change service keys.

Invalid snapshots prevent startup or retain the previous running revision on reload. Update each replica and compare audit revisions. A concurrent revision change can yield `503 policy_changed`. Already dispatched provider requests cannot be recalled. Do not automatically retry chargeable work. The overlay is limited to 1 MiB on disk and normal SDK limits apply to the combined policy.

## Helm sidecar for an existing Deployment

Build the [container](PROXY.md) and publish it privately with an immutable digest. Vendor [deploy/veilmark](../deploy/veilmark) under your application's `charts/veilmark`. This is a Helm library, so it renders inside your existing pod. No gateway Service or Ingress is required.

Set `veilmark.image`, `veilmark.secret` (Secret containing gateway environment keys) and `veilmark.configSecret` (Secret containing `config.json`). Give the application its own separate copy of only its client credentials. Insert these includes into the existing pod spec, adjusting indentation to match.

```yaml
spec:
  template:
    spec:
      containers:
        - name: backend
          image: your-backend-image
      {{- include "veilmark.sidecar" .Values.veilmark | nindent 8 }}
      volumes:
      {{- include "veilmark.volume" .Values.veilmark | nindent 8 }}
```

Use `127.0.0.1:8787` from the backend container. `GET /healthz` checks process liveness. `GET /readyz` runs a synthetic worker and model inspection cached for five seconds. It does not test provider access, quotas or billing. The [monitoring dashboard](../monitoring/veilmark.json) includes rates for each evaluation decision. Tune resources, quotas and probes under representative load. Use the existing shared quota mechanism for multiple replicas.

## Verify

From a checkout run `npm test`, `npm run test:python`, `npm run load:gateway` and `npm run load:assistant`. Set `PYTHON` if your Python executable is named differently. The test uses a Windows named pipe or Unix loopback TCP. The upstream APIs are mocked. Validate real providers, cluster operation, key rotation, independent accuracy and your incident response process before using sensitive traffic.

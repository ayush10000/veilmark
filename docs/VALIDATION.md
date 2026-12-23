# Validation guide for Veilmark 0.6

**Use synthetic data for evaluation.** A clean result means no configured rule matched. Residual text can still identify people. Keep raw files, production traffic, credentials, prompts and individual evaluation records outside this repository.

## Choose the enforcement point

| Surface | What it does | Boundary |
| --- | --- | --- |
| Playground | Runs strict rules in the current tab | Demonstration only. Users control their own browser |
| SDK | `redact(text, {strict:true})` | Caller must handle exceptions and stop on `text === null` |
| Gateway chat | Inspects supplied history, text parts and replies | Strict by default. Each request stands alone |
| Gateway inspection | Checks one text input locally for a permitted purpose | Uses local detection without contacting an LLM or executing tools |
| File preflight | Extracts local text and optionally adds trained entity recognition | Review only. Never sends originals to chat |

Gateway chat and local inspection both run [bundled ML classifiers](CONTEXT.md) by default. This can add new blocks and masks, including `Organization`. Disable this layer per client with `"ml": false`. The original browser and SDK rules do not require the model.

### Strict mode

The gateway enables `strict` for each client unless explicitly set to false. The SDK preserves its previous default. Both modes keep the original secret rules. Strict mode adds multilingual context, spoken digits, selected credential formats, and conservative denials.

| Category | Example or signal | Strict action |
| --- | --- | --- |
| Name, Phone, Email | Selected Indian-language introductions, spoken Hindi digits, spaced email aliases | Mask |
| EmployeeID, Transaction | Employee or customer reference, UTR, RRN or payment reference | Mask |
| BirthDate, Location, NetworkID | Labelled birth date, residence, coordinates, IPv4 or MAC address | Mask |
| Minor, Medical | Explicit age under 18, child-related phrasing, diagnosis or prescription | Withhold |
| Secret | Selected passwords, connection credentials and tokens in text or code | Withhold |
| Injection, Encoded | Common instruction overrides, system prompt requests, certain encoded runs | Withhold |
| Combined identifiers | At least two different kinds among Location, BirthDate, PostalCode and EmployeeID | Withhold |

These are heuristics. An age mention cannot establish age or parental authority. A medical mention may be a general question. Codes, unusual spelling and unlabelled facts can pass. Some compatible labels take priority over others. Long opaque strings can trigger a block. Use `terms` with `block: ['Custom']` for internal project names, private prompt phrases or organization-specific values. Do not load provider credentials as custom terms.

The gateway also examines the supplied transcript for cross-message denials and repeated names, checks masked joins and withholds ambiguous text parts. It does not keep a central transcript. Applications must isolate users, limit history to an authorized session and supply relevant turns together. Once sent, an earlier partial message cannot be retracted. Output rules also inspect newly generated identifiers regardless of whether they are real. They cannot determine factual accuracy or prevent every disclosure of a paraphrased system instruction.

## Scoped local inspection

Grant the client an explicit list of `operations`. The default is `["chat"]`. Inspection uses the same bearer authentication, local admission limits, optional shared store, grant checks and worker isolation as chat. Its sole successful payload contains masked text, a decision and category counts. A block returns 403 with no text.

```json
{
  "id": "research",
  "keyEnv": "VEILMARK_RAG_KEY",
  "roles": ["user"],
  "operations": ["rag", "memory", "document", "output", "tool"],
  "strict": true,
  "maxInputBytes": 32768,
  "block": ["Account", "Card", "Aadhaar", "Custom"],
  "terms": ["Project Mango"]
}
```

Send `POST /v1/inspect` with `Content-Type: application/json` and one of the permitted sources.

```json
{"source":"rag","text":"Email demo@example.org for help."}
```

Only the sanitized text should feed retrieval, persistence, or further processing. Check every retrieved passage **after** document authorization. Recheck the assembled prompt via chat. For memory, inspect writes and reads and enforce owner, expiry and deletion in the application. For tools, inspect textual arguments and results separately. Native model tool calls remain denied. The application must approve the tool, parameters, permissions and effects independently. The inspection response grants no right to execute anything.

## Application authorization and key rotation

Supply an explicit region alias on the configured provider, a per-client region allowlist, an audit key and a distinct application grant key. The deployment operator must verify the actual endpoint, location, sub-processors and retention terms. An alias only checks configuration consistency.

```json
{
  "auditKeyEnv": "VEILMARK_AUDIT_KEY",
  "provider": {
    "url": "https://approved.example/v1/chat/completions",
    "model": "support-v1",
    "keyEnv": "VEILMARK_PROVIDER_KEY",
    "region": "in"
  },
  "clients": [{
    "id": "support",
    "keyEnv": "VEILMARK_SUPPORT_KEY",
    "grantKeyEnv": "VEILMARK_GRANT_KEY",
    "purposes": ["support"],
    "regions": ["in"],
    "roles": ["user"],
    "operations": ["chat", "rag"],
    "maxInputBytes": 32768,
    "maxTokens": 256,
    "rpm": 30,
    "concurrency": 2,
    "block": ["Card", "Aadhaar", "Account"]
  }]
}
```

The example URL is a placeholder. Inject distinct random secrets through your secret manager. In a **trusted backend**, check identity, scope, current processing authority, withdrawal status and any required consent or guardian approval first. Never expose the signing key in user-facing code. Only call this example after those checks. The approved flag must come from the backend's decision.

```js
import {issueGrant} from './proxy/controls.mjs'

export async function inspectApprovedText(text, authorizedByPolicy) {
  const body = JSON.stringify({source: 'rag', text})
  const grant = issueGrant({
    key: process.env.VEILMARK_GRANT_KEY,
    client: 'support', purpose: 'support', region: 'in',
    model: 'support-v1', operation: 'rag', body,
    approved: authorizedByPolicy, ttl: 30
  })
  const response = await fetch('http://127.0.0.1:8787/v1/inspect', {
    method: 'POST', body,
    headers: {
      authorization: 'Bearer ' + process.env.VEILMARK_SUPPORT_KEY,
      'content-type': 'application/json',
      'x-veilmark-grant': grant
    },
    signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) throw Error('Withheld')
  return (await response.json()).text
}
```

Approval is bound to the client, operation, purpose, model, region and serialized request bytes for up to 60 seconds. The gateway verifies an application assertion. It cannot determine whether a person's consent was valid. Issue a fresh grant for each request. Reuse is refused locally while the process is alive. Add [shared quotas](PROXY.md#shared-quotas-for-multiple-replicas) for cross-replica enforcement. Redis retains an opaque nonce for 125 seconds. Synchronize clocks. Do not rely on replay state surviving eviction. A grant is checked before dispatch. A previously admitted call may complete after grant expiry.

To rotate client credentials, temporarily configure `nextKeyEnv` on the same client. Both keys share limits. Move callers, replace the old key and remove the secondary entry across replicas. Use `disabled: true` and roll out configuration for persistent revocation. Embedded hosts can call `server.revokeClient(id)` on each running instance. Revocation prevents new calls and withholds a pending reply but cannot undo a provider request. Keep signing, audit, quota and provider keys separate. Rotate these through coordinated restarts.

When `auditKeyEnv` is set, the audit sink receives numbered HMAC-chained metadata records. Group by run and preserve emission order. Store the final tag independently and run `verifyAudit(key, records, trustedFinalTag)`. Missing, modified and reordered entries fail verification against that checkpoint. The built-in sink is best effort. Provide a protected external collector, checkpoint storage, access controls, retention limits and alerts for missing events. No body, raw grant or key belongs in a tracing system.

## Local files and models

Use the source checkout, Python 3.11+, Node 20+ and an isolated, low-privilege worker with outbound networking disabled, a protected temporary directory and OS resource limits. Install approved dependencies and model files before processing. See the [synthetic test workflow](../.github/workflows/intake.yml). Never use your application's secrets or shared credentials in the file worker.

```sh
python intake/preflight.py ./synthetic.csv
python intake/preflight.py ./synthetic.txt --show-masked
python tests/preflight.py
```

The normal CLI prints aggregate decisions only. Exit code 0 means reviewable, 1 means blocked, and 2 means unavailable or unsupported. Never send original files on failure. Only use `--show-masked` privately, as omissions can remain visible. Treat all extracted text as untrusted. No redacted binary or preserved document layout is produced.

| Type | Local dependency and behavior |
| --- | --- |
| TXT, Markdown, common source files, JSON, CSV | UTF-8 text. JSON keys become field labels, duplicate keys fail. CSV requires a header and matching row widths |
| DOCX, XLSX | Install defusedxml. Extract Word paragraphs, comments and tabular sheet data. Reject detected embedded media, external relationships, binary parts and worksheet formulas |
| PNG, JPEG | Pillow and Tesseract. Set OCR_LANG for installed languages. Only OCR text is inspected |
| PDF | Poppler utilities plus image dependencies. Check text and OCR every page, up to eight pages. Reject encrypted documents |
| WAV | pywhispercpp and WHISPER_MODEL pointing to a trusted local model file. Mono 16 kHz 16-bit PCM up to 120 seconds |
| Optional named entities | Install spaCy and set NER_MODEL to an installed, trusted pipeline directory with a named entity recognizer. Adds masks for people, places, dates and organizations in local preflight only |

The CLI limits files to 8 MB, expanded Office data to 16 MB and extracted text to 50,000 UTF-16 units in the final scanner. Worker timeout is 120 seconds. It discards original file metadata from the review output. It does not certify the binary, inspect every metadata field or detect faces, handwriting, signatures, voices, non-text image content or arbitrary encodings. OCR and transcription errors may hide sensitive text. The HTTP gateway still rejects binary attachments, image URLs, tools and audio.

## Evaluate a private holdout

Keep the labels independent of development and protect the file outside the checkout. Assign non-overlapping, sorted UTF-16 offsets, start inclusive and end exclusive. Fully annotate positives and clean documents. Use types exported by the SDK. A synthetic example follows.

```json
{"text":"a@example.org","expected":"masked","spans":[{"type":"Email","start":0,"end":13,"critical":true}]}
{"text":"OTP 3456","expected":"blocked","spans":[{"type":"Secret","start":4,"end":8}]}
{"text":"When will my order ship?","expected":"unchanged","spans":[]}
```

Run `node tests/holdout.mjs /private/cases.jsonl` with strict ML, then append `--rules-only` to compare with strict rules. The additional label `Organization` is allowed. Exit 1 means the proposed release thresholds were missed or coverage was insufficient. Exit 2 means an invalid or unreadable dataset. This tiny example intentionally fails the minimum sample check. The script prints aggregate counts and types only.

A full-span hit can include extra characters. Typed precision requires the exact type and both boundaries. Blocking an entire document does not give credit for every span. The proposed pilot gate checks at least 100 clean documents, at least 10,000 critical spans including secrets, 99.99% critical coverage, 99.9% full coverage, 99% exact typed precision, no missed required blocks, no unnecessary blocks and no incomplete allowed documents. These are engineering choices. Review thresholds, statistical confidence, language slices, failure severity, document mix and duplicate rates with an independent reviewer.

## Operational validation and remaining release work

Run `npm test` for the SDK, gateway and scorer. Use `npm run stress:gateway` for short local stages at 40, 120, 250, 500 and 40 requests/s. The harness uses eight callers and reports actual throughput and scheduling delay. It can fall behind under overload. Run `npm run soak:gateway` for five minutes or set `SOAK_SECONDS=259200` and `SOAK_RPS=40` for 72 hours on a dedicated test machine. The in-memory mock incurs no API charges. Keep long tests supervised and preserve the aggregate results. Measure deployed uptime, cost and real model latency separately.

Before sensitive data is enabled, assign owners and record evidence for the controls that cannot be verified inside this codebase.

| Review | Required evidence |
| --- | --- |
| People and data | Legal review for the specific purpose, consent or other processing authority, withdrawal, children's data, individual rights, minimization, residency and processor agreements |
| Storage and transport | Private network boundaries, TLS beyond loopback, protected credentials, encryption at rest, access logs, deletion from provider stores, vectors, backups and memory verified against retention policy |
| Model risk | Independent holdout, threat assessment, provider-specific synthetic checks, model retention settings, authorization of retrieval and tools, response review |
| Availability | Multi-node and region failover drills, multi-day load, memory trend, sustained 99.99% availability against an agreed window, gateway overhead measured independently of model latency |
| Incident handling | Named response owner, disclosure triage, containment, key revocation drill, restoration test, independent penetration test and retest of critical findings |

No automated check in this project certifies compliance, availability or production safety.

# Security and reporting

Use fabricated data in reports. Report unexpected disclosure privately through the maintainer of your distribution. Do not paste customer text, logs, secrets, or real identifiers in a public issue. Include version, platform, synthetic reproducer and expected result. This archive has no public reporting inbox or support SLA.

Each SDK call checks one complete plain-text string. The gateway checks each role, text part and reconstructed response. Do not rely on frontend code for enforcement. Check again at a trusted boundary. Reject unsupported content, exceptions and blocked responses. Never retry raw text or log the input. Keep outbound integrations disabled unless separate application controls approve the result. Sensitive context and derived metadata may remain even after masking.

There is no guarantee of detection. Review output before sharing. Attachments, split streams, encoded input, indirect identifiers, free-form names, arbitrary secrets and unlabelled numbers are outside the coverage guarantee. No compliance certification is implied.

## Optional tool authorization

Keep the operator, approval and application signing keys separate and restrict each to its trusted backend. Verify identity, ownership and purpose against authoritative application data before approving or executing. Treat review details as sensitive. Keep them out of analytics, logs and model prompts. Tool credentials belong only in the executor. Block alternate paths around it.

Pending proposals are local to one process. Route decisions to that instance and pause each replica separately. A pause cannot undo in-flight work. Enforce durable idempotency at the destination and reconcile unknown results before retrying. See [the action guide](docs/ACTIONS.md).

## Optional private assistant

Use a dedicated assistant client. The grant issuer is a trusted authorization boundary. Never expose it as a generic signing service. Read [the session lifecycle and deployment requirements](docs/ASSISTANT.md) before enabling it. Only a verified profile name can be reintroduced in the greeting. Tickets contain sensitive state and have no per-ticket server-side revocation. Enforce session ownership, logout, latest-ticket checks and role changes at the issuer. Do not pass returned greetings or account results back to a model. The payment callback must check current permissions and tenant ownership on every read.

## Additional controls in 0.5

[Review the validation guide](docs/VALIDATION.md) before enabling document extraction or signing. Run file preflight with a separate, isolated identity, blocked network access, no gateway keys and ephemeral storage. Third-party parser and model dependencies are separate from the Node gateway image. Test their exact approved versions independently. A local extraction result does not clear the original file for sharing.

The container workflow checks for critical advisories in the final image using Grype. A successful scan depends on image contents and database freshness. Build reproducibly with approved digests, retain the image identity and scan again before release. A container check cannot assess the host, application or independent local model environment.

## Gateway review for 0.4.0

This is a developer review with automated checks. Independent assessors have not audited this release. For background see [OWASP guidance on sensitive information disclosure](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/). The gateway holds plaintext in process memory during inspection. A missed value can reach the model, even if the returning answer is later blocked.

| Boundary | Tested protections | Responsibility outside this process |
| --- | --- | --- |
| Application to gateway | Separate bearer keys, role allowlists, request size bounds, header validation and strict text fields | Authenticate people and authorize use. Keep keys server side. Prevent direct upstream access |
| Gateway to model | Rebuilt payload, fixed HTTPS destination, blocked redirects, no caller credentials or arbitrary metadata | Restrict outbound networking, approve provider retention and model choices |
| Model to application | Complete UTF-8 scan, rejection of truncated output, unsupported fields excluded, generic errors | Treat all replies as untrusted text. Handle prompt injection separately and never execute reply content |
| Monitoring | Payload-free audit events, credential separation and no-store response headers | Disable request capture in proxies and tracing. Restrict access to counts, disable core dumps and define a retention window |
| Availability | Worker deadlines, local concurrency, optional shared leases and fail-closed quota acquisition | Rate-limit unauthenticated traffic at ingress. Test real replica failures and enforce cost controls |

Reproduce the local review with `npm test`. Inspect [gateway tests](tests/proxy.test.mjs), [SSE tests](tests/stream.test.mjs), [HTTPS checks](tests/network.mjs) and [Redis checks](tests/redis.mjs) before changing policy. Test only with synthetic data in isolated environments.

Before enabling live data, obtain an independent review of the deployed system, including credentials, ingress, network egress, data flows, logs, policy overrides and incident handling. Record findings and retest fixes. If a disclosure is suspected, suspend forwarding, revoke affected credentials, preserve restricted metadata and follow the organization's incident process. Recovery must never route uninspected messages directly to a provider.

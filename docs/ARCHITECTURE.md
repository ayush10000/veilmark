# How Veilmark handles a refund request

A customer types “My refund is late. Call me on my registered number.” A model can classify the complaint without knowing the number. Looking up the payment requires a verified account. Preparing a refund requires a separate decision about a particular destination and amount.

Veilmark exposes different paths for these jobs. The application chooses the path and supplies identity from its own authenticated session.

## Where data goes

```mermaid
flowchart TD
  App["Application backend"] --> Route{"Requested operation"}
  Route -->|Inspect| Local["Local inspection"]
  Local --> Result["Return screened text or block"]
  Route -->|Chat| Screen["Screen messages"]
  Screen -->|Allowed| Model["Configured model"]
  Model --> Reply["Inspect reply before delivery"]
  Route -->|Account lookup| Account["Authorize signed account request"]
  Account --> Read["Read-only application adapter"]
  Route -->|Tool proposal| Plan["Check policy and screen text"]
  Plan --> Planner["Local or provider planner"]
  Planner --> Review["Validate references and prepare review"]
  Review --> Decide{"Signed approval and fresh permission check?"}
  Decide -->|Yes| Handler["Registered application handler"]
  Decide -->|No| Stop["No execution"]
```

This diagram shows the main paths. Inspection can also block a request before dispatch. The account path illustrates the payment lookup in the assistant demo. Ordinary chat cannot call a registered tool.

| Component | Responsibility | Source |
| --- | --- | --- |
| Application | Verify the user, select the operation and provide a trusted review surface | [Example backend](../examples/actions.mjs) |
| Detector | Apply rules and optional local classifiers to text | [SDK](../index.mjs) and [hybrid detector](../proxy/context.mjs) |
| Gateway | Route requests and enforce configured controls | [Server](../proxy/server.mjs) and [grants](../proxy/controls.mjs) |
| Planner | Propose an allowed tool with typed references | [Planner configuration](ACTIONS.md) |
| Action service | Check references, store pending proposals and consume decisions | [Action implementation](../proxy/actions.mjs) |
| Executor | Enforce ownership, business rules and durable duplicate prevention at the destination | [Integration contract](ACTIONS.md#wire-up-a-backend) |

## Why a reference works

![A refund moves from a signed request through masking and private review to a mock handler](diagrams/refund-flow.svg)

In the [refund example](../examples/actions.mjs), the model receives `[UPI_1]` and `[EMAIL_1]`. It can select the UPI reference without receiving either original value. The gateway checks the proposed tool and arguments against the configured rule and resolves the reference from the current request. The amount and currency come from the signed request.

The review contains sensitive information. Show it only to the authenticated reviewer. Keep it out of model prompts and analytics. The backend should sign a decision only after the reviewer has checked the exact destination and amount.

## What happens after review

```mermaid
sequenceDiagram
    participant App as Trusted app
    participant G as Gateway
    participant P as Planner
    participant H as Handler
    App->>G: Signed proposal request
    G->>P: Screened text and allowed tools
    P-->>G: Tool and argument references
    G-->>App: Proposal ID and private review
    alt Reviewer rejects
        App->>G: Signed rejection
        G-->>App: Rejected, proposal consumed
    else Reviewer approves
        App->>G: Separately signed approval
        G->>G: Consume proposal and recheck access
        alt Authorized
            G->>H: Resolved arguments and idempotency key
            H-->>G: Status
            G-->>App: Status
        else Permission revoked
            G-->>App: Denied
        end
    end
```

A timeout after dispatch leaves the outcome uncertain. Reconcile the proposal ID with the destination before retrying. A second approval cannot recover an already consumed proposal. Pending state lives in process memory, so restart or expiry invalidates it. Route both steps to the same instance.

## What the demo cannot prove

- **Recipient intent.** With “Do not refund old@bank. Refund new@bank instead,” the mock planner selects the first UPI reference. That reference has the correct type and the wrong meaning. The application should require an unambiguous selection and verify the destination against its records.
- **Complete masking.** In a synthetic test, “Please send the receipt to me, Ankit Kumar” reached the mock provider with the name intact. The detector also treated “Cloud Storage” as a location in a clean sentence. See [evaluation results](EVALUATION.md) and [local model limits](CONTEXT.md).
- **Verified human identity.** The demo simulates a reviewer. A signed decision proves that a signing service issued it. The application is responsible for authenticating the person and recording their choice.

For operational details, see [action setup](ACTIONS.md), [deployment](INFRASTRUCTURE.md) and [security boundaries](../SECURITY.md).

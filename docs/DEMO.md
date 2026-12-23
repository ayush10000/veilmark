# Veilmark in two minutes

Run this walkthrough from a cloned checkout with Node.js 20 or newer and npm. The demos use synthetic data and local mocks. They need no API keys, package installation or payment account.

```sh
git clone https://github.com/ayush10000/veilmark.git
cd veilmark
```

## 0:00–0:30 · Inspect a conversation

```sh
npm run demo
```

```text
Mock provider received: I spoke with [NAME_1] yesterday.
App received: Email [EMAIL_1] for help.
OTP withheld before dispatch (HTTP 403).
```

Point out the two directions of inspection. The gateway masks a name on the way out and an email on the way back. The 403 is expected. The second prompt contains a one-time password and never reaches the provider.

## 0:30–0:55 · Look up an account

```sh
npm run demo:assistant
```

```text
Synthetic provider received: My name is [NAME_1]. Check my payment for [UPI_1]. Call [PHONE_1].
Select Check latest payment.
Hi Aarav Mehta! Your latest payment failed due to insufficient funds.
```

The demo simulates the selection. The account adapter supplies the payment status. The signed-in account identifies the customer, so the model does not have to infer identity from the message.

## 0:55–1:25 · Reject an action

```sh
npm run demo:actions
```

```text
Synthetic provider received: Prepare a refund to [UPI_1]. Email [EMAIL_1].
Private review: prepare_refund demo@bank 250 INR
Non-interactive demo defaults to rejection.
Decision: rejected Mock executions: 0
Repeat approval refused. No money moved.
```

Compare the first two lines. The reviewer sees the recipient and amount. The planner sees placeholders. The default decision leaves the execution count at zero.

## 1:25–2:00 · Approve once

```sh
npm run demo:actions -- --interactive
```

This creates a fresh proposal. Check the private review, type `approve` and press Enter. Any other answer rejects it.

```text
Decision: completed Mock executions: 1
Repeat approval refused. No money moved.
```

The demo attempts to approve the same proposal again. The gateway refuses the second attempt. No external payment service is connected.

If you record the walkthrough, use only the synthetic examples. Close with the [refund diagram](diagrams/refund-flow.svg) and the [known limitations](ARCHITECTURE.md#what-the-demo-cannot-prove). To inspect the assertions, open the [chat](../examples/quickstart.mjs), [account](../examples/assistant.mjs) and [action](../examples/actions.mjs) examples.

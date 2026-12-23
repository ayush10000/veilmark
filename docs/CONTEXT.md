# Veilmark local context model

## Using the gateway

The 0.6 gateway enables local inference for existing clients by default. No model downloads, Python service, GPU, remote inference endpoint or extra API credentials are needed. Every inspection worker loads a copy of the bundled weights once. Only a rebuilt chat request that passes inspection is sent to the configured chat provider. Local `POST /v1/inspect` calls stay inside the gateway.

To enable the local checker without making model calls, use a server-side client with only the `document` operation in your [gateway config](PROXY.md). The full gateway still requires valid provider settings at startup.

```json
{
  "id": "review",
  "keyEnv": "VEILMARK_REVIEW_KEY",
  "roles": ["user"],
  "operations": ["document"],
  "strict": true,
  "ml": true
}
```

Send `{"source":"document","text":"Yesterday, Rahul Sharma visited Apollo Hospital in Dehradun."}` to `POST /v1/inspect` with this client's bearer key. Expect the following response.

```json
{
  "text": "Yesterday, [NAME_1] visited [ORGANIZATION_1] in [LOCATION_1].",
  "counts": {"Name": 1, "Organization": 1, "Location": 1},
  "decision": "masked"
}
```

Adding `regarding his diabetes treatment` before the period triggers a medical denial in strict mode. The gateway returns HTTP 403. No model-generated span ever grants permission to release a blocked request.

For chat clients keep `chat` in `operations`. The scanner applies to supplied history, text parts, joined text, assistant replies and reconstructed buffered SSE. Ambiguous split messages can be withheld. No server-side conversation memory or online learning is added. The audit record includes the boolean `ml` flag and the merged category counts when available.

Set `"ml": false` on a client to run only the original rules. Remove `Organization` from that client's block list first. Using `"block": ["Organization"]` with ML enabled denies the entire message on recognized organizations. `strict` independently controls mandatory medical and other high-sensitivity denials. With strict mode disabled, medical predictions are masked unless explicitly blocked. The model artifact is required at startup even if every client opts out. A missing or mismatched artifact prevents startup. A scan exceeding the worker's limits withholds the request.

## Node.js SDK

The main SDK entry point and browser playground remain rules-only. Use Node ESM for the local trained detector. From the checkout import `./proxy/context.mjs`. After installing the tarball use the following package import.

```js
import {redactHybrid} from 'veilmark/context'

const result = redactHybrid('I spoke with Priya Kapoor yesterday.', {
  strict: true,
  block: ['Account', 'Card']
})
if (result.text === null) throw Error('Withheld')
// result.text is "I spoke with [NAME_1] yesterday."
```

The Node helper is synchronous. Keep it off latency-sensitive event loops or use the gateway workers. The SDK defaults to `strict: false`. The [existing return contract](API.md) still applies, with `Organization` added to the contextual category list. Discard raw text on blocks or exceptions. Never fall back to a direct provider call.

## How it was trained

Run the following from a source checkout with Node 22. The training code and synthetic data generator are in [ml](../ml). The runtime package ships weights, features and inference code only.

```sh
npm run check:context
npm run evaluate:context
npm test
```

`check:context` rebuilds the model in memory and checks both serialized files. `npm run train:context` intentionally replaces `proxy/context-model.json` and `proxy/context-model.sha256`. Review both in version control before restarting the gateway. Do not use private logs as training examples. The checksum detects drift in a trusted checkout. Authenticate the release through your deployment process as well.

The trainer uses an authored synthetic corpus with 6,986 distinct strings and 35,155 candidate examples including repeats and negatives. These are training counts. No customer messages or IndiaPII-Bench records are read by the training script.

- The span classifier scores one to four consecutive title-cased tokens. It uses nearby words, word shapes, length, suffixes and boundaries. Seeded stochastic gradient descent trains a four-class multinomial logistic regression over 2,774 features. During training most personal and place spellings are hidden from lexical features. Institution examples retain information about the last word.
- A small separate binary logistic regression uses immediate neighboring words around 30 specified health terms. Its training examples contrast personal references with general discussion. It does not infer diagnoses.
- The runtime adds spans for names and places at a softmax score of 0.82 or higher and organizations at 0.90 or higher. Health mentions require a logit of at least 1.4. These are engineering thresholds, not calibrated probabilities. Weights are rounded to thousandths.
- Rules and predictions use the same normalized input and original UTF-16 offset mapping. Overlapping spans merge before masking, and blocks win. Repeated recognized names can be masked elsewhere in the same input. Original rule checks also run independently for messages with multipart or cross-turn boundaries.

## Limits and evaluation

The first model targets English and a few Romanized Hindi support phrases. Names in other scripts, lowercase names, all-capitals, very long names and uncommon spellings can be missed. Existing multilingual rules remain active. Capitalized business labels can be mistaken for names or places. Predictions do not verify real identities or distinguish invented facts from actual personal data. Some innocuous medical questions can be blocked. The offline spaCy, OCR and transcription tools are independent of this model.

The [development panel](../ml/evaluate.mjs) contains 64 short synthetic messages, intentionally focused on contextual cases. The rules covered 3 of 42 spans. Hybrid inspection covered 36 with exact boundaries and categories, blocked all five personal medical examples and changed 2 of 30 clean messages. Five allowed messages still had an incomplete detection. The panel informed development and does not establish independent accuracy.

A local Node 22 CPU run on Windows measured 6,400 warm scans per mode over these short messages. P95 inspection time was about 0.106 ms for strict rules and 0.161 ms for hybrid mode. This excludes queueing, HTTP, provider generation, initialization and large inputs. Use the [gateway benchmark](EVALUATION.md) and repeat on your hardware.

For a private evaluation, run the [holdout scorer](VALIDATION.md#evaluate-a-private-holdout) twice on the same independently labeled, approved data, once with `--rules-only` and once without. The scorer now defaults to strict hybrid mode. Include benign documents and examples the model has not seen. Track false positives, blocked documents, misses by language, exact typed precision and the cost of any partial disclosure separately. Never treat the synthetic results as a guarantee.

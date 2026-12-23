# What the tests establish

## Infrastructure branch regression check

The [strict hybrid run](https://github.com/ayush10000/veilmark/actions/runs/51295680300/job/158457685553) reproduced 12,038 covered spans and 11,486 exact boundaries on 2,000 synthetic documents. It still allowed 21 documents with incomplete masks. The new contact rules add targeted examples without improving the aggregate numbers on this corpus. Exercise international phones, Unicode mailbox names, address labels and ordinary lookalikes on separate holdouts before adoption.

## Version 0.6 local model

[Reproducible benchmark run](https://github.com/ayush10000/veilmark/actions/runs/51245661134/job/158292510890) using the pinned 2,000-document synthetic corpus described below. Both versions used strict mode. The corpus was excluded from model training, but it has guided development. These comparisons do not constitute an independent test.

| Metric | Strict rules | Strict rules plus local classifiers |
| --- | ---: | ---: |
| Fully covered sensitive spans | 11,976 / 12,065 | 12,038 / 12,065 |
| Full-span coverage | 99.26% | 99.78% |
| Exact boundaries, ignoring class | 11,477 | 11,486 |
| Names fully covered | 1,929 / 2,001 | 1,991 / 2,001 |
| Addresses fully covered | 1,213 / 1,230 | 1,213 / 1,230 |
| Allowed documents with one or more misses | 52 | 21 |
| Blocked documents | 286 | 286 |
| Lookalike negatives touched | 369 / 1,403 | 369 / 1,403 |
| Predicted spans | 13,311 | 14,442 |

**Tradeoff.** The new model covered 62 more name spans. Ten names and 17 addresses still lacked full coverage. Predictions increased by 1,131. The labels do not cover every new model category, so unchanged lookalike counts cannot establish unchanged precision. Review excessive masking on your own traffic. A separate [contextual development panel](CONTEXT.md#limits-and-evaluation) found two false alarms in 30 clean messages.

A 30-second Windows Node 22 integration check at 40 requests/s completed 1,200 requests with the local classifiers on. All 960 forwarded mock calls and 240 expected blocks matched expectations. P95 was 19.215 ms from dispatch and 34.047 ms from scheduled start. This short synthetic check excluded actual LLM latency. Repeat on deployment hardware.

## Version 0.5 validation

The [0.5 benchmark job](https://github.com/ayush10000/veilmark/actions/runs/51101031884/job/157795942302) evaluated both SDK profiles. Each covered 11,976 of 12,065 labelled spans, missed full coverage in 52 unblocked documents and blocked 286 documents. Strict mode flagged 369 of 1,403 lookalike negatives, compared with 295 under the SDK default. The broader policy affects benign business references as well as new sensitive contexts. This dataset does not establish the efficacy of the added secret, medical, minor or instruction rules. Evaluate separate labels using [the holdout scorer](VALIDATION.md#evaluate-a-private-holdout).

The [offline intake checks](https://github.com/ayush10000/veilmark/actions/runs/51101032123) used generated files. A PNG and a PDF containing a test OTP were withheld after OCR. A synthetic spoken password example was withheld after local WAV transcription. A separate trained English recognizer masked entities in a short text fixture. These are functional tests only. The [two-instance test](https://github.com/ayush10000/veilmark/actions/runs/51101601369) verified a shared Redis approval nonce, simulated loss of quota connectivity, shutdown of one gateway and recovery on a second. Both gateways ran on the same CI runner.

A five-minute development run at 40 requests/s on Windows and Node 22 completed 12,000 requests with 9,600 masked mock calls and 2,400 expected blocks. P95 was 18.447 ms after dispatch and 34.847 ms from the scheduled start. Peak sampled process RSS was 86 MiB. The subsequent ramp included additional history checks. Each stage lasted ten seconds with a new process, so cold starts, other local jobs and scheduling affect latency.

| Offered requests/s | Completed/s rounded | P95 after dispatch, ms | P95 from scheduled start, ms |
| ---: | ---: | ---: | ---: |
| 40 | 40 | 64.06 | 81.41 |
| 120 | 120 | 45.22 | 184.83 |
| 250 | 250 | 34.53 | 63.23 |
| 500 | 499 | 27.34 | 461.06 |
| 40 | 40 | 32.08 | 91.52 |

All 9,500 ramp responses matched the synthetic expectations. The high scheduling delay shows why throughput alone is inadequate for sizing. The proposed 50 ms target was not consistently met. No availability SLO or long-run memory stability is established here.

### Image and integration checks

The original runtime failed the critical advisory check. The revised image copies only the Node 24 executable from the Node build stage, installs runtime dependencies and runs with a non-root account. [The repeat scan](https://github.com/ayush10000/veilmark/actions/runs/51102727414/job/157801917842) reported zero matches across 20 packages. This applies to that build and advisory database only. It excludes optional Python tools, model weights and the deployment host.

[The final runtime checks](https://github.com/ayush10000/veilmark/actions/runs/51102727476) passed on the local Ollama model and Redis alongside the two detector profiles. Repeat them against your intended infrastructure and an independent workload before handling sensitive traffic.

## Earlier development fixtures

The development checks below use synthetic strings. The fixtures were used during development. They cannot establish the chance of leaking a real customer's data.

| Suite | Before changes to those cases | After corrections |
| --- | --- | --- |
| First 41 sensitive cases | 30 covered or blocked on v0.2.0 | 34 exact masked spans and 7 secret blocks |
| First 20 ordinary cases | 7 flagged | 2 flagged |
| Additional 33 challenge cases | 6 misses on the interim detector | 28 exact masked spans and 5 secret blocks |
| Additional 16 ordinary cases | 5 flagged on the interim detector | 2 flagged |

The remaining false alarms involve a postal PIN and an order number in each set. Other examples can fail too. The challenge cases caught a hyphenated name, a spoken number, an obfuscated email, a login code, a name after an introduction and a slash-separated PAN. These cases now serve as regression tests. Run `node tests/quality.mjs` and `node tests/review.mjs` to see the current errors.

The package regression suite generates 7,000 additional combinations of seven Indian ID formats, four digit sets, varied separators and inserted zero-width characters. Each variant must return the expected type, original offsets, masked text and policy block. These generated combinations measure resilience to formatting changes within known patterns. They provide no estimate for unknown formats.

Measure an independent, labelled sample of actual workload formats before choosing a release threshold. Include regional languages, ambiguous numbers, negatives, long transcripts, misspellings and multiple entities per document. Track complete-span recall, precision, document leakage rate, correct blocks and unnecessary blocks separately. Record failures by category and language. Use approved de-identified data in a protected environment. Do not submit customer data to this repository.

## External synthetic corpus

We evaluated the default SDK policy on 2,000 English and Hinglish documents from [IndiaPII-Bench v1.0 by MaskFlow AI](https://huggingface.co/datasets/maskflow-ai/indiapii-bench), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The workflow uses the original JSONL from revision `eca9abbc42000198d8ad32c450b3e34a0d4b4171`, verifies its SHA-256 and converts code-point offsets to UTF-16 for scoring. We publish aggregate results only. We used the results and examples to improve the rules. This is developer-run regression evidence, with no blind holdout or independent audit.

| Metric | [Before detector changes](https://github.com/ayush10000/veilmark/actions/runs/51093770089/job/157770382273) | [Updated detector](https://github.com/ayush10000/veilmark/actions/runs/51095771160/job/157777403468) |
| --- | ---: | ---: |
| Sensitive spans fully covered out of 12,065 | 8,601 (71.29%) | 11,976 (99.26%) |
| Exact boundaries out of 12,065 | 7,167 | 11,477 (95.13%) |
| Lookalike negatives touched out of 1,403 | 855 | 295 (21.03%) |
| Documents blocked out of 2,000 | 857 | 286 |
| Unblocked documents with at least one uncovered span | 1,143 | 52 |

**52 of the 1,714 unblocked documents still contained at least one incompletely covered label.** Across all documents, 72 names and 17 addresses lacked full coverage. Some lookalikes are deliberately masked, including email addresses labelled as negatives for UPI. A production decision needs a workload-specific assessment of the harm of each miss and false alarm.

A covered span fits inside a single prediction regardless of category or extra characters. An exact match has identical endpoints, also regardless of category. Both metrics include predicted spans on blocked documents. An entire blocked document does not automatically earn credit for all labels. A negative counts as flagged if any prediction overlaps it. None of these metrics estimates general production accuracy or correct classification.

[The pilot workflow](../.github/workflows/pilot.yml) downloads the pinned file and runs `node tests/external.mjs path/to/bench.jsonl --pinned`. The gate checks coverage and exact boundaries, limits false alarms, blocked and partially covered documents, and caps the number of predictions. Review any change to the thresholds. To evaluate a separate dataset privately, omit `--pinned` and supply one JSON object per line. Include both sensitive spans and lookalikes, using zero-based Unicode code-point offsets and exclusive ends. Keep datasets outside the checkout. Use only approved synthetic or properly de-identified examples. The evaluator prints labels and aggregate metrics, so labels must contain no sensitive data.

```json
{"text":"demo@bank inv-42","entities":[{"label":"UPI_VPA","value_class":"positive","start":0,"end":9},{"label":"ORDER","value_class":"hard_negative","start":10,"end":16}]}
```

## Gateway load and integration testing

On Windows with Node 22.23.2, `npm run soak:gateway` ran for 300.05 seconds on the [intermediate 0.4.0 build](https://github.com/ayush10000/veilmark/commit/1c5ae2e3be1b54fa53f5fafc780c427ae1c2be1c). Eight callers sent 12,000 small requests at an offered 40/s over a named pipe. All 9,600 mock calls and 2,400 input blocks matched expectations. Median response time was 2.34 ms, p95 was 53.81 ms and p99 was 157.88 ms. Peak sampled RSS was 85 MiB. The largest delay in starting a scheduled request was 402 ms, excluded from the response percentiles. This short run predates the final name and multipart changes. Re-run on dedicated hardware before sizing a deployment.

`npm run load:gateway` checks 1,000 requests without pacing. Both harnesses exclude real model latency, shared quota service calls and TCP/TLS. The [SDK benchmark](../LOAD-TEST.md) exercises different code. For production capacity planning run a longer staged test with realistic message sizes, bursts, mixed response modes, failover and a cost cap. Track end-to-end latency including admission delay, error rates, queue pressure, memory and provider usage.

[Integration checks](https://github.com/ayush10000/veilmark/actions/runs/51096603505) use a real local Ollama model (smollm2:135m) through a test TLS relay and a real Redis server through a CLI adapter. They check prompt masking, JSON and SSE compatibility, atomic concurrency, lease expiry, client isolation and shared rate limits. The [SDK checks](https://github.com/ayush10000/veilmark/actions/runs/51095770933) cover Node 20, 22 and 24, package installation, types and a loopback HTTPS mock. The [container smoke test](https://github.com/ayush10000/veilmark/actions/runs/51096960915) verified local input blocking and both response modes under a non-root account with no external network. No commercial model endpoint, managed Redis REST service, distributed deployment or independent security assessment is covered by these results.

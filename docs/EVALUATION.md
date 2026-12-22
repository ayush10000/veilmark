# What the tests establish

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

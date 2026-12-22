# What the tests establish

The following checks use synthetic strings, a mock model and local hardware. The fixtures were used during development. They cannot establish the chance of leaking a real customer's data.

| Suite | Before changes to those cases | After corrections |
| --- | --- | --- |
| First 41 sensitive cases | 30 covered or blocked on v0.2.0 | 34 exact masked spans and 7 secret blocks |
| First 20 ordinary cases | 7 flagged | 2 flagged |
| Additional 33 challenge cases | 6 misses on the interim detector | 28 exact masked spans and 5 secret blocks |
| Additional 16 ordinary cases | 5 flagged on the interim detector | 2 flagged |

The remaining false alarms involve a postal PIN and an order number in each set. Other examples can fail too. The challenge cases caught a hyphenated name, a spoken number, an obfuscated email, a login code, a name after an introduction and a slash-separated PAN. These cases now serve as regression tests. Run `node tests/quality.mjs` and `node tests/review.mjs` to see the current errors.

Measure an independent, labelled sample of actual workload formats before choosing a release threshold. Include regional languages, ambiguous numbers, negatives, long transcripts, misspellings and multiple entities per document. Track complete-span recall, precision, document leakage rate, correct blocks and unnecessary blocks separately. Record failures by category and language. Use approved de-identified data in a protected environment. Do not submit customer data to this repository.

## Gateway benchmark

Run `npm run load:gateway` on a dedicated test host. A local Windows run with Node 22.23.2 and two workers completed 1,000 HTTP requests over a named pipe with eight concurrent callers. It forwarded 800 correctly masked requests to the in-memory mock and withheld 200 OTP requests. All expected response checks passed. The run measured 788 requests/s with 14.24 ms p95 and 19.01 ms p99. This is a short, closed-loop test with small fixtures. It excludes real provider latency, TCP and TLS. The separate CI network test uses loopback HTTPS and synthetic credentials.

The [older SDK benchmark](../LOAD-TEST.md) uses a different, fixed arrival schedule. Do not compare its rates directly with this proxy run. No real provider or distributed system is benchmarked here.

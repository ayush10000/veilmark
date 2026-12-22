# Veilmark 0.2.0 · Load test

This measures the packaged SDK locally, without live users, external traffic or credentials. The result is specific to this worker pool and host. It does not measure Vercel hosting, browser frame rate, AI latency or end-to-end HTTP behavior.

## Reproduce

Run one profile at a time from the extracted source directory. Requires Node 20 or later. For a release check, install the bundled tarball in an empty project, copy load.mjs beside that project's package.json, then run the same node commands. Use the target hardware, representative payloads and actual service objectives before setting production limits.

| Command | Purpose |
| --- | --- |
| node load.mjs smoke | 3 seconds at 100 mixed calls/s. Included in CI after package installation |
| node load.mjs baseline | 30 seconds at 200 mixed calls/s |
| node load.mjs standard | 65 seconds total across short, steady, burst and limit profiles |
| node load.mjs overload | 5 seconds at 8,000 mixed calls/s. Expected to fail on modest hardware |
| node load.mjs soak | Optional 10-minute sustained run at 300 mixed calls/s. Not run in the attached results |

Each run overwrites load-PROFILE.json in the working directory. An exit status of 1 indicates a failed check or execution error. JSON from the measured release is saved separately under results/. Default pass criteria are zero drops, zero exceptions, zero wrong outputs, and scheduled-to-completion p95 within the row budget. These engineering thresholds were selected for this benchmark and are not a service guarantee. The overload profile intentionally uses the same pass rules. Use a dedicated load host for repeatable results.

## Workload and interpretation

- Two Node worker threads on this host, capped at two or the available parallelism if lower. Each warms up on 128 synthetic examples. A separate scheduler maintains fixed arrival deadlines and up to 64 waiting jobs plus active work. The worker pool is part of the test harness only.
- Eight synthetic patterns include PAN, mobile, UPI, email, Devanagari Aadhaar-style digits, account, OTP, an unchanged message and custom policy checks. Each gets a ticket prefix and padding. Short cases contain 256 UTF-16 units, mixed cases are 90% short and 10% 4,096 units, and limit cases contain 50,000. Repetition and padding do not model arbitrary production text.
- totalMs starts at the planned arrival, including timer delays, worker dispatch, fixture generation, queueing, checks and return messaging. redactMs only covers the synchronous SDK operation in a worker. Percentiles exclude drops. Counts distinguish deliberate policy blocks from failed checks. A drop means the harness could not admit a job, potentially because of scheduler stalls. No raw payload is forwarded.
- Peak memory is process RSS sampled every 100 ms during measurement, including the workers and harness. This may miss short spikes. CPU seconds are aggregated across threads. Timing and memory vary by machine and other processes. A single run cannot rule out memory leaks.
- For a real service, run redaction outside the main request loop, limit outstanding work, reject overload explicitly and never substitute the original input when redaction is delayed or fails. Test the integrated service separately with representative data. This checks exact output and policy decisions on fixtures, not real-world detection accuracy.

## Recorded local run

Windows, Node 22.23.2, Intel Core i3-6100, two worker threads. SDK 0.2.0 installed offline.

|Scenario|Offered/s|Completed|Dropped|Wrong or error|Total p95 ms|Total p99 ms|SDK p95 ms|Peak MiB|Budget ms|Gate|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
|smoke|100|300|0|0|20.873|31.277|6.144|77.09|150|Pass|
|baseline|200|6000|0|0|17.252|44.925|5.214|90.898|100|Pass|
|short|500|5000|0|0|12.952|14.836|1.282|79.113|100|Pass|
|steady|500|14957|43|0|14.991|24.707|4.448|96.957|100|Fail|
|burst|2000|19972|28|0|26.673|32.981|2.916|98.16|150|Fail|
|limit|15|225|0|0|61.243|79.888|50.332|147.008|350|Pass|
|stress|8000|24543|15457|0|18.104|23.134|1.749|90.184|150|Fail|

Use 200 mixed calls/s as a starting point for further tests on this hardware. The 500 mixed calls/s run missed the zero-drop goal. High throughput in stress mode does not imply reliable delivery.

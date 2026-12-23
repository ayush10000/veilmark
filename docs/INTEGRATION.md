# Integration and deployment

For a chatbot, [use the gateway](PROXY.md) to inspect all supplied messages and the returned text. Run `npm run demo` in the source checkout to see an offline round trip. Use the SDK instructions below when your own application controls inspection. The browser playground has no connection to the gateway.

## Choose the processing boundary

Place the SDK in the code path that constructs the outgoing payload. For a support ticket, send only the fields needed for the task. A masked body does not protect a name in the subject, message history, attachment, URL or tracing metadata.

1. Apply your application's access and purpose checks.
2. Validate the incoming schema and reject unsupported attachments or oversized input.
3. Inspect each complete text field. Withhold the entire payload if any field is blocked or inspection fails.
4. Build a fresh payload from reviewed outputs. Never spread the original object into it.
5. Keep the model credential on the server. Inspect responses separately if needed.

The [working example](../examples/before-send.mjs) tests all three paths without sending a request. For a multi-message conversation, each call starts a new label map. Two occurrences of [NAME_1] in separate messages may refer to different people. Avoid automatic re-identification.

## TypeScript

```ts
import { redact, type Policy } from 'veilmark'

const policy: Policy = { block: ['Secret', 'Aadhaar'], mode: 'solid' }

export function candidateForReview(text: string): string | null {
  try {
    return redact(text, policy).text
  } catch {
    return null
  }
}
```

If this returns null, stop. An empty string is distinct from a blocked result. An unchanged result still needs review.

## Browser

Copy public/veilmark.js into your own static assets and load it before the listener. Example for a local HTML file beside that script:

```html
<textarea id="source" spellcheck="false"></textarea>
<button id="inspect">Review</button>
<pre id="preview"></pre>
<script src="./veilmark.js"></script>
<script>
  const output = document.querySelector('#preview')
  document.querySelector('#inspect').onclick = () => {
    output.textContent = 'Withheld'
    try {
      const result = Veilmark.redact(document.querySelector('#source').value)
      output.textContent = result.text ?? 'Withheld'
    } catch {
      output.textContent = 'Cannot inspect this input'
    }
  }
</script>
```

Use textContent for untrusted output. If your content security policy restricts inline script, put the listener in a separate local JS file. The supplied playground already uses separate scripts. Do not rely on UI checks alone to enforce server policy.

## Host the playground

For a static host, serve the contents of public/ only. On Vercel use the repository root, Other preset, no build command and public output. The repository includes vercel.json. No model keys or hosted database are required. Keep session replay and third-party analytics off pages where users paste messages.

Test the deployed preview with synthetic examples. Check both the redacted and blocked views, import a UTF-8 text file, verify copy and download, and inspect the browser network panel to confirm text is not transmitted. A local clipboard or downloaded file remains under the user's control. Opening public/index.html directly also works for the main workflow. Clipboard access depends on the browser.

## Operations

This is synchronous CPU work. Benchmark on target hardware, set limits before parsing, and use a bounded worker pool if the main event loop must stay responsive. On overload, reject or defer work. The pool in load.mjs is only a benchmark. The standalone SDK does not enforce access or processing rights. The [Node gateway](PROXY.md) adds client authentication and bounded workers. Neither component implements consent management or durable storage.

Test against representative labelled examples. Measure false negatives and false positives separately for each language and category. Include edge cases around Unicode, copied formatting, overlapping terms and legitimate order numbers. Monitor errors and queue delay without recording raw text or original spans. If a new release regresses, revert to the previously reviewed package or pause outbound processing.

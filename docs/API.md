# API reference

The SDK exports `redact(input, policy?)` and the frozen array `types`. The [declarations](../index.d.ts) define the TypeScript contract.

Use [the Node context entry point](CONTEXT.md) for local ML. It exports `redactHybrid(input, policy?)` and supports the additional `Organization` kind. The main `redact` and the standalone browser script remain rule-based.

[Before sending data](#before-sending-data) | [TypeScript](#typescript) | [Browser](#browser) | [Hosting](#host-the-playground)

## Support conversations

The browser and Node detectors share rules for name introductions with initials and surname particles, email sign-offs and numbered street addresses in delivery instructions. The optional Node classifiers can flag additional text. These examples are synthetic regression cases, not a guarantee for unseen formats.

| Input | Expected result |
| --- | --- |
| `My name is J. D. Rao.` | `My name is [NAME_1].` |
| `My name is Ana-Maria de la Cruz.` | `My name is [NAME_1].` |
| `Thanks, Aarav Mehta` | `Thanks, [NAME_1]` |
| `Send it to 12 Lake Road, Pune.` | `Send it to [ADDRESS_1].` |
| `My OTP never arrived` | Unchanged |
| `My OTP is 123456` | Blocked |
| `Delivery address PIN code: 560001` | `Delivery address PIN code: [POSTALCODE_1]` |
| `PIN code: 560001` | Blocked because the purpose is ambiguous |
| `Tracking number: 123456789012` | `Tracking number: [TRANSACTION_1]` |

Explicit 12-digit order, shipment and tracking references stay masked. An Aadhaar or Transaction block policy can still withhold these references. A bare 12-digit number can still match Aadhaar. Value-free support exceptions match narrow phrases. Other phrasings may still be blocked.

## Policy

| Option | Default | Behaviour |
| --- | --- | --- |
| `strict` | `false` | Enable [additional contextual rules and mandatory blocks](VALIDATION.md). Gateway and browser default to true |
| `mode` | `'tokens'` | Use numbered labels or choose `'solid'` for fixed blocks |
| `block` | `[]` | Array of exact category names that should withhold the whole message |
| `terms` | `[]` | Literal, case-insensitive phrases. Up to 30 strings, each 1–100 UTF-16 units. Surrounding spaces are trimmed |

Pass a plain object. Unknown keys, invalid modes, invalid arrays or categories, non-string input, more than 50,000 UTF-16 input units or more than 10,000 candidate matches cause an exception. Handle exceptions separately from normal decisions. Do not split text at the limit and assume it remains protected.

## Return value

| Field | Interpretation |
| --- | --- |
| `decision` | `masked`, `unchanged` or `blocked` |
| `text` | String for masked or unchanged, null for blocked |
| `counts` | Category counts after overlapping spans are merged. Absent categories have zero matches |
| `entities` | List of `{type, start, end, token, blocked}` objects. Original UTF-16 offsets, start inclusive and end exclusive |

```js
redact('Pay demo@bank')
// {
//   decision: 'masked', text: 'Pay [UPI_1]', counts: { UPI: 1 },
//   entities: [{ type: 'UPI', start: 4, end: 13, token: '[UPI_1]', blocked: false }]
// }
```

A label identifies an exact matched substring within this call. It is neither an encrypted value nor a durable pseudonym. Do not restore labels from untrusted text. A literal placeholder in input may look identical to a generated one.

## Detectors

| Type | Looks for | Limitation |
| --- | --- | --- |
| Name | Introductions such as “My name is Ravi Rao” | Capitalisation and context matter |
| Phone | Indian mobile patterns with optional prefixes | Ambiguous digit sequences |
| Email | Addresses containing a dotted domain | Limited address grammar |
| UPI | Handle-like strings such as demo@bank | Dotted domains are classified as Email |
| PAN | Five letters, four digits and a letter | No government verification |
| Aadhaar | Twelve-digit patterns and common masked forms | Order IDs can match |
| Account | Labelled account number patterns | Unlabelled numbers may pass |
| IFSC | Bank routing code format | A routing code can identify a branch |
| Card | 13–19 digit patterns passing a Luhn check | Can miss typos and match unrelated numbers |
| Secret | Selected OTP, PIN, password, token and credential patterns | Always blocks when matched. Does not recognise every credential |
| GSTIN | Indian tax registration format | No validity check |
| ABHA | Grouped health ID or labelled 14-digit value | Addresses may match UPI |
| DrivingLicence | State, office, year and serial | Legacy forms may differ |
| Vehicle | Common registration and BH formats | Other codes can match |
| VoterID | Three letters followed by seven digits | Partial EPIC coverage |
| Passport | Letter and seven digits with an optional separator after two digits | Other reference numbers may match |
| Address | Short numbered addresses following a label | May include adjacent prose or miss part of a multi-line address |
| PostalCode | Labelled six-digit postal fields | Ambiguous PINs can still trigger a block |
| Custom | User-defined substrings | Can match within other words |

The detector normalises characters, removes certain formatting characters and maps matches back to original offsets. Overlapping spans merge. A blocking match takes priority. An email prefix that resembles a UPI handle is excluded from UPI matching. When blocking all email-like addresses, configure both categories. Test ambiguities before deploying.

Names include selected timestamped chat speakers and repeated spellings of up to 32 detected names in the same input. Exact repetitions can refer to different people or ordinary words. No names are remembered across messages. A narrowly formatted dated reference such as `Order reference: ORD-20260101-1234` is excluded from default Aadhaar masking. Add `Aadhaar` to `block` to enforce the stricter rule even for this format. Never use a category match to verify a document or authenticate a person.

## Before sending data

Check access and purpose, enforce size limits and inspect every field you send, including subjects and message history. Build the outgoing payload from reviewed values only. Withhold it if any field is blocked or inspection fails. Keep provider credentials on the server. See the [working example](../examples/before-send.mjs) or use the [gateway](PROXY.md) to inspect both prompts and replies.

Each SDK call starts a fresh label map. Two occurrences of `[NAME_1]` in separate calls can refer to different people.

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

The SDK runs synchronously. Limit input size and measure on your target hardware. The gateway adds bounded workers and client authentication. See [load testing](../LOAD-TEST.md) and [evaluation](EVALUATION.md).

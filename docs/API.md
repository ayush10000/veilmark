# API reference

The SDK exports `redact(input, policy?)` and the frozen array `types`. The [declarations](../index.d.ts) define the TypeScript contract.

## Policy

| Option | Default | Behaviour |
| --- | --- | --- |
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
| Aadhaar | Twelve-digit patterns, including some separators | Order IDs can match |
| Account | Labelled account number patterns | Unlabelled numbers may pass |
| IFSC | Bank routing code format | A routing code can identify a branch |
| Card | 13–19 digit patterns passing a Luhn check | Can miss typos and match unrelated numbers |
| Secret | Selected OTP, PIN, password, token and credential patterns | Always blocks when matched. Does not recognise every credential |
| Custom | User-defined substrings | Can match within other words |

The detector normalises characters, removes certain formatting characters and maps matches back to original offsets. Overlapping spans merge. A blocking match takes priority. An email prefix that resembles a UPI handle is excluded from UPI matching. When blocking all email-like addresses, configure both categories. Test ambiguities before deploying.

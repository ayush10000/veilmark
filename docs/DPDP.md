# India's DPDP framework and AI applications

Reviewed 23 December 2026 for Veilmark 0.6.0. This engineering guide covers selected requirements. Confirm applicability, exemptions, effective dates and sector-specific obligations with counsel before deployment.

## Does the Act apply to my app?

Section 3 of the Digital Personal Data Protection Act, 2023 covers processing in India of personal data collected digitally or collected offline and later digitised. It can also cover processing outside India connected with offering goods or services to people in India. Exclusions and exemptions apply, including specific cases of publicly available data. Finding something online alone does not establish the exclusion.

If you decide why and how to process customer data, you may be the **Data Fiduciary**. The person the data concerns is the **Data Principal**. A provider processing data on your behalf may be a **Data Processor**. Check whether the provider also uses prompts for its own purposes. Running the detector locally still involves processing personal data.

## What has taken effect?

The government phased in the Act and the final Digital Personal Data Protection Rules, 2025. The dates below follow the published commencement schedule.

| Phase | Selected provisions |
| --- | --- |
| November 2025 | Definitions and provisions establishing the Data Protection Board of India, among others. Rules 1, 2 and 17–21 commenced on publication. |
| November 2026 | Section 6(9), section 27(1)(d) and Rule 4 cover Consent Manager registration and related oversight. Veilmark does not act as a registered Consent Manager. |
| May 2027 | The 18-month phase includes sections 3–5, most of section 6 and sections 7–17. Rules 3, 5–16, 22 and 23 commence in this phase. This includes the safeguards and breach duties discussed below. |

## A refund ticket, from intake to reply

A support agent wants to classify a delayed refund. The customer supplied a phone number and UPI handle. If the classifier needs only the issue, send just “My refund is late.” Keep payment lookup in an authorised backend. Where free text is necessary, route it through the gateway before contacting the model.

1. Limit the fields your app collects and forwards. Keep raw tickets out of analytics and request traces.
2. Inspect the text. The gateway can replace detected values with `[UPI_1]` and `[PHONE_1]`. On a block or inspection error, stop delivery. Never retry directly with the original text.
3. Check the reply before displaying or saving it. A response check cannot undo disclosure to a provider. A rare event, location or order history can still identify someone after masking.
4. Run `npm run demo` from the repository root with Node.js 20+. The offline demo uses a name, email and OTP. Verify that the mock sees a masked name, the app receives a masked email and the OTP request gets HTTP 403 without reaching the mock.

## Which controls help?

| Act and final Rules | How Veilmark helps | What your organisation must address |
| --- | --- | --- |
| Grounds, notice and consent (sections 4–7, Rule 3) | Mask unnecessary identifiers. Optional signed purpose grants can restrict requests to purposes approved by your backend. | Establish a lawful purpose and applicable ground. For consent, give an itemised notice, limit data to what is necessary, record consent and support withdrawal. A signed grant alone proves none of these. |
| Processor accountability (section 8(1)–(2), Rule 6) | Centralise access to an approved provider. | Use a valid processor contract where required. Review training, retention, subprocessors and security terms. The fiduciary remains accountable. |
| Reasonable safeguards (section 8(5), Rule 6) | Rule 6(1)(a) lists masking among possible measures. Screen inputs and outputs, restrict client access and block detected secrets. | Secure transport and storage, monitor access, protect backups, test recovery and assess missed detections. Placeholders can remain linkable to a person. |
| Breach response (section 8(6), Rule 7) | Audit metadata can help investigate gateway decisions. A blocked request alone does not establish a breach. | On becoming aware of a personal data breach, notify affected individuals and the Board without delay. Send further details to the Board within 72 hours of awareness unless it allows more time on written request. Veilmark sends no notices. |
| Retention and rights (sections 8, 11–14, Rules 6, 8 and 14) | Screening before storage can reduce identifiers in downstream systems. | Provide rights and grievance channels. Coordinate correction and erasure across processors, indexes and logs. Account for mandatory retention, including Rule 8(3)'s one-year minimum for the specified Seventh Schedule purposes. Gateway metadata alone cannot satisfy this duty. |
| Children (section 9, Rules 10 and 12) | Policy checks can flag some child-related text. | The Act generally treats anyone under 18 as a child. Address verifiable parental consent, detrimental processing, tracking, behavioural monitoring and targeted advertising restrictions. Check applicable exceptions. Text detection cannot verify age or guardianship. |
| Overseas processing (section 16, Rule 15) | Routing restrictions can narrow provider choices. | Verify actual processing, storage and onward transfers against government restrictions and sector rules. A region label cannot establish residency. |

## Before enabling live traffic

Use [gateway configuration](PROXY.md) to restrict callers and [local inspection](VALIDATION.md#scoped-local-inspection) for text that bypasses chat, including retrieval and tools. Test with synthetic tickets in your users' languages. Check what reaches the provider, tracing system and storage when inspection succeeds, blocks or fails. Review [measured misses](EVALUATION.md) and the [security limitations](../SECURITY.md). Assign owners for incident response and data requests.

## Official sources

- [India Code — Digital Personal Data Protection Act, 2023](https://www.indiacode.nic.in/bitstream/123456789/22037/1/a2023-22.pdf), including the section 1 commencement note for G.S.R. 843(E).
- [Gazette of India — Digital Personal Data Protection Rules, 2025, G.S.R. 846(E)](https://egazette.gov.in/WriteReadData/2025/267650.pdf). See Rule 1 for commencement and Rules 6–8 for safeguards, breach response and retention.
- [MeitY — enforcement timeline and related notifications](https://www.meity.gov.in/documents/act-and-policies/enforcement-timeline-for-the-dpdp-act-2025-gDOxUjMtQWa?pageTitle=Enforcement-Timeline-for-the-DPDP-Act-2025.pdf). Read the Rules together with the December 2025 corrigendum (G.S.R. 892(E)) and check for later notifications.

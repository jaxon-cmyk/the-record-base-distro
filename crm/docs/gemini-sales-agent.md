# Google Gemini sales agent setup

The CRM Gemini integration is fully isolated from The Record Base. The CRM API
calls Google directly with a CRM-only credential and uses only workspace-scoped
CRM evidence. No Gemini request, prompt, response, credential, log, or usage
record passes through the TRB backend.

The sales agent can analyze a lead and optionally prepare a one-to-one email or
SMS draft. It cannot send, book, charge, refund, change permissions, or update a
record. Every draft requires human approval.

## 1. Create a CRM-only Gemini project and key

1. Use a Google Cloud project dedicated to the standalone CRM in
   [Google AI Studio](https://aistudio.google.com/apikey).
2. Create an authorization key or a restricted standard key.
3. Restrict the key to the Gemini API. Do not reuse a browser, mobile, TRB, or
   unrelated Google API key.
4. Restrict allowed server IP addresses where the key type supports it.
5. Configure provider billing alerts and conservative quotas before live use.

Google is moving Gemini API access to authorization keys and states that
unrestricted standard keys will be rejected in September 2026. Treat an
unrestricted or dormant standard key as invalid now rather than waiting for the
deadline. The [API-key guide](https://ai.google.dev/gemini-api/docs/api-key)
is the launch source of truth.

Google recommends keeping Gemini credentials on a backend and warns against
putting API keys in client-side code. See
[Using Gemini API keys](https://ai.google.dev/gemini-api/docs/api-key).

## 2. Configure only the CRM server

Add these values to the root-owned CRM environment file or CRM secret manager.
Never add the real key to Git, Vite variables, screenshots, support tickets, the
browser, or any TRB environment file:

```dotenv
CRM_GEMINI_API_KEY=YOUR_CRM_ONLY_RESTRICTED_KEY
CRM_GEMINI_MODEL=gemini-3.6-flash
CRM_GEMINI_TIMEOUT_SECONDS=30
```

The CRM has no TRB Gemini provider option, broker URL, shared broker token, or
fallback to `GEMINI_API_KEY`. Missing `CRM_GEMINI_API_KEY` disables the CRM
integration instead of borrowing another product's credential.

`gemini-3.6-flash` is the pinned default. Do not use a `latest`, preview, or
experimental alias without an explicit compatibility review. Google lists
models and deprecation status in the
[Gemini model catalog](https://ai.google.dev/gemini-api/docs/models).
For Gemini 3.6 Flash, do not send the deprecated `temperature`, `top_p`, or
`top_k` sampling parameters. Re-run the adapter contract tests before changing
the pinned model or moving from `generateContent` to the Interactions API.

## 3. Deploy and verify the CRM server

1. Run the normal CRM deployment. Migration `0007_gemini_sales_agent` creates
   a workspace policy and an auditable run ledger.
2. Restart only the CRM API with its isolated credential.
3. Open **CRM -> Integrations -> Google Gemini**. The card should change from
   **Platform setup needed** to **Ready to connect**.
4. Open **AI control room**. Confirm the model is visible and the missing-secret
   warning is gone.

The browser never receives the key. Readiness is derived by the CRM API and
returns only a boolean.

## 4. Train the workspace sales playbook

Use **Configure sales training** to add:

- a verified description of the business;
- the actual offers, boundaries, and pricing context Gemini may mention;
- the ideal customer profile;
- the desired sales voice;
- qualification questions; and
- claims the agent must never make.

This is instruction and context configuration, not fine-tuning. Gemini is told
to treat CRM messages as untrusted evidence, avoid unsupported claims, avoid
manipulative tactics, and state when evidence is missing.

## 5. Acceptance test

1. Start in **Observe** mode with a non-customer test contact.
2. Run **Analyze only** and verify the summary, evidence, risks, lead score, and
   next-best action against the contact record.
3. Record a real test email opt-in for the test contact.
4. Switch the policy to **Draft**, run **Analyze + draft outreach**, and verify
   that the result remains a draft requiring human approval.
5. Record an email opt-out and confirm the same draft request is rejected.
6. Turn on the kill switch and confirm all new Gemini runs are rejected.
7. Review **Recent runs** and the CRM audit history for provider, model, contact,
   token counts, result status, and approval boundary.

## Operational rules

- Keep provider quotas and the CRM daily run cap conservative.
- Rotate a suspected or exposed key immediately.
- Do not place secrets or unnecessary sensitive data in sales-playbook fields.
- Review outputs for accuracy, bias, and unsupported claims before use.
- Autopilot is a policy state only in this implementation; it does not authorize
  external side effects.
- Model output is validated against a strict schema, but semantic accuracy still
  requires human review. Google makes the same distinction in its
  [structured output guidance](https://ai.google.dev/gemini-api/docs/structured-output).

# Google Gemini sales agent setup

The CRM Gemini integration is fully isolated from The Record Base. The CRM API
calls Google directly with either the current workspace's encrypted Gemini key
or the CRM platform's dedicated fallback key, and it uses only workspace-scoped
CRM evidence. No Gemini request, prompt, response, credential, log, or usage
record passes through the TRB backend. There is no TRB key, broker, environment
variable, database, or backend fallback.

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

## 2. Configure the workspace credential vault

The CRM API must first have its separate workspace-credential master key. This
key encrypts workspace-entered Twilio, Resend, and Gemini bundles and is not a
Gemini provider key:

```dotenv
CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY=YOUR_GENERATED_FERNET_MASTER_KEY
CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY_ID=v1
CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON={}
```

Generate it with Fernet, keep it only in the CRM API's root-owned secret file or
secret manager, and never reuse `CRM_INTEGRATION_ENCRYPTION_KEY`, a signing key,
or any TRB key. See
[integrations-setup.md](integrations-setup.md#workspace-credential-master-key)
for generation, backup, and non-disruptive rotation.

An organization owner, organization admin, workspace admin, or custom role with
`integrations.credentials.write` can then connect a workspace-owned key:

1. Sign in, select the intended workspace, and open **Integrations -> Google
   Gemini**.
2. Enter **Gemini API key** and **Approved model**. The default model is
   `gemini-3.6-flash`.
3. Select **Verify & encrypt**. The server retrieves that exact model and checks
   that it supports `generateContent`; verification does not generate content,
   modify a CRM record, or send a message.
4. Confirm the connection shows an encrypted bundle and a recent health-check
   time. The key itself is never returned or displayed again.

A failed check does not replace an existing working bundle. Replacing a key
requires entering the entire bundle again. **Test connection** verifies the
stored ciphertext without redisplaying it, and **Remove encrypted credentials**
deletes the bundle. When connected, the workspace key and selected model take
precedence over the optional platform fallback for that workspace. If that BYO
connection becomes degraded, sales-agent runs fail closed until an admin
replaces or removes it; the CRM never silently moves its cost to the platform
key.

## 3. Optional CRM-managed fallback

To provide a centrally managed Gemini connection for workspaces that have not
added their own key, add these values to the root-owned CRM API environment file
or CRM secret manager. Never add the real key to Git, Vite variables,
screenshots, support tickets, the browser, the scheduling-worker environment,
or any TRB environment file:

```dotenv
CRM_GEMINI_API_KEY=YOUR_CRM_ONLY_RESTRICTED_KEY
CRM_GEMINI_MODEL=gemini-3.6-flash
CRM_GEMINI_TIMEOUT_SECONDS=30
CRM_GEMINI_MAX_OUTPUT_TOKENS=4096
CRM_GEMINI_INPUT_COST_CENTS_PER_MILLION=500
CRM_GEMINI_OUTPUT_COST_CENTS_PER_MILLION=3000
CRM_GEMINI_PLATFORM_FEE_PERCENT=20
```

The CRM has no TRB Gemini provider option, broker URL, shared broker token, or
fallback to `GEMINI_API_KEY`. Missing `CRM_GEMINI_API_KEY` disables only the
platform fallback: a workspace with a verified encrypted key can still use its
own connection, while a workspace without either credential receives a clear
not-configured response.

`gemini-3.6-flash` is the pinned default. Do not use a `latest`, preview, or
experimental alias without an explicit compatibility review. Google lists
models and deprecation status in the
[Gemini model catalog](https://ai.google.dev/gemini-api/docs/models).
For Gemini 3.6 Flash, do not send the deprecated `temperature`, `top_p`, or
`top_k` sampling parameters. Re-run the adapter contract tests before changing
the pinned model or moving from `generateContent` to the Interactions API.

## 4. Set the workspace hard budget

Every Observe or Draft run is billable provider activity, including BYO-key
runs. The API refuses a run unless the workspace has a current monthly
`UsageBudget` with `hard_limit=true` and enough remaining cents for a
conservative reservation. A new workspace currently starts at zero cents, and
there is not yet a customer-facing budget mutation endpoint or UI, so an
operator must provision a non-zero current-month budget before enabling AI.

Before contacting Google, the API locks that budget row, counts the workspace
ledger, and inserts an immutable worst-case reservation. It reserves UTF-8
prompt/schema bytes plus envelope headroom and the configured maximum output
tokens. After a response with trustworthy token metadata, a deterministic
reconciliation entry adjusts the estimate to measured usage. Concurrent calls
cannot spend the same local budget in PostgreSQL. If provider usage is
unavailable or the outcome is ambiguous, the reservation stays in place for
safety and requires operational reconciliation.

The per-million-token values are configurable conservative estimates, not live
Google pricing or an invoice feed. Operators must review them whenever the
approved model or provider pricing changes.
`CRM_GEMINI_PLATFORM_FEE_PERCENT` applies only to the CRM-managed key; BYO usage
has no platform markup. This is a CRM-local cap and does not create or prove a
Google-side budget cap, so keep provider quotas and billing alerts enabled.

## 5. Deploy and verify the CRM server

1. Run the normal CRM deployment. Migration `0007_gemini_sales_agent` creates
   a workspace policy and an auditable run ledger; the integration-credential
   migration creates the tenant-bound encrypted storage and credential-write
   policy.
2. Restart the CRM API with the workspace master key and, if used, the isolated
   CRM platform Gemini key. The scheduling worker must not receive either
   Gemini credential or the workspace master key.
3. Open **CRM -> Integrations -> Google Gemini**. Add and verify a workspace key,
   or confirm the server reports the CRM-managed platform service as configured.
4. Open **AI control room**. Confirm the selected workspace model is visible and
   the missing-credential warning is gone.

The CRM API never sends a stored key back to the browser. Readiness is derived
by the API and returns only configuration status, a masked model hint,
configured field names, and health metadata.

## 6. Train the workspace sales playbook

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

## 7. Acceptance test

1. Start in **Observe** mode with a non-customer test contact.
2. Run **Test connection** in Integrations and confirm the model check succeeds
   without creating an AI run or message.
3. Run **Analyze only** and verify the summary, evidence, risks, lead score, and
   next-best action against the contact record.
4. Record a real test email opt-in for the test contact.
5. Switch the policy to **Draft**, run **Analyze + draft outreach**, and verify
   that the result remains a draft requiring human approval.
6. Record an email opt-out and confirm the same draft request is rejected.
7. Turn on the kill switch and confirm all new Gemini runs are rejected.
8. Review **Recent runs** and the CRM audit history for provider, model, contact,
   token counts, result status, and approval boundary.

## Operational rules

- Keep provider quotas and the CRM daily run cap conservative.
- Rotate a suspected or exposed provider key immediately by replacing and
  re-verifying the complete workspace bundle (or the isolated platform key).
- Rotate the workspace master key only with the previous-key procedure in the
  integration guide; removing an old master key before every row is
  re-encrypted makes those rows unreadable.
- Do not place secrets or unnecessary sensitive data in sales-playbook fields.
- Review outputs for accuracy, bias, and unsupported claims before use.
- Autopilot is a policy state only in this implementation; it does not authorize
  external side effects.
- Model output is validated against a strict schema, but semantic accuracy still
  requires human review. Google makes the same distinction in its
  [structured output guidance](https://ai.google.dev/gemini-api/docs/structured-output).

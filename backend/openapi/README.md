# TRB Desk AI Escalation Action

This Action creates a normal TRB Desk ticket and sends the initial staff alert to
`jaxon@jaxonwestmusic.com`. Later staff replies continue through the existing ticket
reply email workflow to the customer's submitted email address. The initial escalation
email also sets that customer address as `Reply-To` and includes a **Reply to Customer**
mail link, so replying from the staff inbox addresses the person who submitted the issue.

## Server configuration

Set a long random secret in the deployed backend environment:

```text
TRB_GPT_ACTION_API_KEY=<long-random-secret>
TRB_GPT_ESCALATION_EMAIL=jaxon@jaxonwestmusic.com
```

The email variable is optional because the server defaults to the address above. The
API key is required; the endpoint returns `503` when it is not configured.

## GPT editor configuration

1. Open the TRB customer-support GPT and select **Edit GPT**.
2. Under **Actions**, select **Create new action**.
3. Import or paste `trb_gpt_support_action.yaml`.
4. Choose **API Key** authentication with a custom header.
5. Set the header name to `X-TRB-GPT-Key` and use the same secret configured on the server.
6. Set the privacy policy URL to `https://therecordbase.com/privacy-policy`.
7. Test `createSupportEscalation` in Preview, then update the GPT.

Add this behavior to the GPT instructions:

```text
When an issue needs human escalation, collect the customer's name, email, category,
subject, and a concise summary. Collect release title, UPC, store, or relevant link
only when needed. Never request passwords, payment credentials, bank details, tax IDs,
private API keys, or security codes.

Before calling createSupportEscalation, show the complete escalation summary and ask:
"Should I email this information to TRB Support?" Call the action only after the user
explicitly confirms. Set consent_to_email to true only after that confirmation. After
success, give the customer the returned ticket number. Never claim the escalation or
email succeeded unless the Action response confirms it.
```

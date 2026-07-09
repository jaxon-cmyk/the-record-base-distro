# TRB Desk AI Escalation Action

This Action creates a normal TRB Desk ticket and sends the initial staff alert to
`jaxon@jaxonwestmusic.com`. Later staff replies continue through the existing ticket
reply email workflow to the customer's submitted email address. The initial escalation
email also sets that customer address as `Reply-To` and includes a **Reply to Customer**
mail link, so replying from the staff inbox addresses the person who submitted the issue.
After the ticket is stored, the customer receives a separate confirmation email containing
the ticket number, subject, status, summary, and Support Center link. That confirmation uses
the staff escalation address as `Reply-To`.

The Action also exposes `getSupportEscalationUpdate` for tickets created by
`createSupportEscalation`. Ticket creation returns a private `ticket_lookup_token`; the GPT
passes it in the JSON body of the ticket lookup Action. The database stores only a hash of
the token. Fetch responses are limited to customer-visible status and ticket messages.
The token works for that ticket only. It is included in the customer's confirmation email so
the customer can check the ticket in a later GPT conversation. It is not included in the staff
alert. The GPT may accept it from the customer for lookup but must not repeat it afterward.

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
2. Paste `trb_gpt_creator_instructions.txt` into **Instructions**.
3. Under **Actions**, select **Create new action**.
4. Import or paste `trb_gpt_support_action.json` into **Schema**. The equivalent
   YAML schema remains available as `trb_gpt_support_action.yaml`.
5. Choose **API Key** authentication with a custom header.
6. Set the header name to `X-TRB-GPT-Key` and use the same secret configured on the server.
7. Set the privacy policy URL to `https://therecordbase.com/privacy-policy`.
8. Test `createSupportEscalation` in Preview, then use its returned ticket ID and private
   lookup token to test `getSupportEscalationUpdate`.
9. Update the GPT.

The Action schema must be pasted into the Action's **Schema** field, not the GPT
Instructions field. Paste the whole YAML document beginning with `openapi: 3.1.0`;
partial or re-indented `components` content can produce a "schemas subsection is not
an object" validation error.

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
email succeeded unless the Action response confirms it. Use `staff_email_sent` and
`customer_email_sent` to report each delivery accurately. A returned ticket number means
the ticket exists even if one email could not be delivered; do not create a duplicate.
```

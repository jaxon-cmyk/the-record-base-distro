# The Record Base

## Jaxon West Music Admin

`https://jaxonwestmusic.com/admin` is a separate owner-only project inbox for Jaxon West Music. Its owner-requested first-run password is stored only in the backend source. The server hashes it in MongoDB, burns it after its first successful login, and requires a new password before contact or email controls are available. Keep the first password private and do not reuse it anywhere else.

Jaxon West Music invoicing is isolated from The Record Base billing. Configure these production variables with credentials from the Jaxon West Music Stripe account only:

- `JAXONWESTMUSIC_STRIPE_API_KEY`
- `JAXONWESTMUSIC_STRIPE_WEBHOOK_SECRET` for `https://jaxonwestmusic.com/api/webhook/jaxonwestmusic-stripe`
- `JAXONWESTMUSIC_RESEND_API_KEY` for Jaxon West Music CRM and invoice emails (kept separate from TRB's `RESEND_API_KEY`)
- `JAXONWESTMUSIC_EMAIL_FROM` (defaults to `Jaxon West Music <hello@jaxonwestmusic.com>`; the sending domain must be verified with the email provider)
- `JAXONWESTMUSIC_REPLY_TO_EMAIL` (defaults to `jaxonswest@gmail.com`)

Subscribe that Stripe webhook to `invoice.paid`, `invoice.payment_failed`, `invoice.voided`, and `invoice.marked_uncollectible`. The Jaxon West Music invoice endpoint never falls back to `STRIPE_API_KEY`, which remains reserved for The Record Base.

## Compliance Storage

Tax forms are stored locally on the server under:

- `secure_docs/compliance`

The upload flow renames files to:

- `[User_ID]_[Legal_Name]_TaxForm_[Timestamp]`

The admin interface now includes an owner-only area:

- `Owner Vault`

Only the `owner` role can access that page.

## Google Calendar Booking

The owner-only `Booking Calendar` admin page connects the public `/book` scheduler to a Google Calendar account. Configure a Google Cloud OAuth 2.0 Web application with the Calendar API enabled and set:

- `GOOGLE_CALENDAR_CLIENT_ID`
- `GOOGLE_CALENDAR_CLIENT_SECRET`
- `GOOGLE_CALENDAR_TOKEN_ENCRYPTION_SECRET` (a long random production secret)
- `GOOGLE_CALENDAR_REDIRECT_URI` (optional; defaults to `${PUBLIC_API_BASE_URL}/api/admin/calendar/oauth/callback`)

Add the exact redirect URI shown on `/admin/calendar` to the OAuth client's authorized redirect URIs. The OAuth consent screen must include the Calendar events and free/busy scopes requested by the app.

# The Record Base

## Jaxon West Music Admin

`https://jaxonwestmusic.com/admin` is a separate owner-only project inbox for Jaxon West Music. Its first-run password is read from the `JAXONWESTMUSIC_ADMIN_BOOTSTRAP_PASSWORD` environment variable and is only needed until the admin credential exists in MongoDB. The server hashes it in MongoDB, burns it after its first successful login, and requires a new password before contact or email controls are available. Keep the first password private and do not reuse it anywhere else.

Jaxon West Music invoicing is isolated from The Record Base billing. Configure these production variables with credentials from the Jaxon West Music Stripe account only:

- `JAXONWESTMUSIC_STRIPE_API_KEY`
- `JAXONWESTMUSIC_STRIPE_WEBHOOK_SECRET` for `https://jaxonwestmusic.com/api/webhook/jaxonwestmusic-stripe`
- `JAXONWESTMUSIC_RESEND_API_KEY` for Jaxon West Music CRM and invoice emails (kept separate from TRB's `RESEND_API_KEY`)
- `JAXONWESTMUSIC_EMAIL_FROM` (defaults to `Jaxon West Music <hello@jaxonwestmusic.com>`; the sending domain must be verified with the email provider)
- `JAXONWESTMUSIC_REPLY_TO_EMAIL` (defaults to `jaxonswest@gmail.com`)

Subscribe that Stripe webhook to `invoice.paid`, `invoice.payment_failed`, `invoice.voided`, and `invoice.marked_uncollectible`. The Jaxon West Music invoice endpoint never falls back to `STRIPE_API_KEY`, which remains reserved for The Record Base.

## TRB Mail and staff receiving

TRB Mail is a separate staff mailbox system. It does not replace the existing support-ticket workspace; only mailboxes explicitly configured with ticket routing create or update a ticket. Configure these production variables:

- `RESEND_API_KEY` for outgoing mail
- `RESEND_RECEIVING_API_KEY` with Full access for retrieving received email content and transport message IDs; falls back to `RESEND_API_KEY` if omitted, but a Sending access key cannot receive
- `RESEND_RECEIVING_WEBHOOK_SECRET` with the `whsec_...` signing secret from the Resend webhook
- `STAFF_MAIL_FROM_ADDRESSES` as a comma-separated allowlist of verified Resend sending addresses, such as `support@therecordbase.com,billing@therecordbase.com,info@therecordbase.com,jaxon@therecordbase.com`

In Resend, add an `email.received` webhook pointing to:

`https://admin.therecordbase.com/api/webhook/staff-mail`

Administrators manage identities, staff readers/senders, signatures, active status, and ticket routing at `/admin/receiving/settings`. Staff use `/admin/receiving` to access only authorized mailboxes. The endpoint rejects unsigned requests and ignores duplicate webhook deliveries. Resend must separately verify the domain/addresses for sending; the settings screen exposes whether each address is present in the configured sending allowlist.

### Ticket reply sender identities

TRB Desk's public-reply composer includes a **From** selector, defaulting to `support@therecordbase.com`. Both ticket replies and individual-user emails offer **Custom email address**, allowing staff to enter an `@therecordbase.com` sender without first creating a mailbox. Existing mailbox access and disabled-mailbox restrictions still apply. Other domains require an administrator-configured address in `STAFF_MAIL_FROM_ADDRESSES` and provider authorization. This sets the outgoing identity; it does not provision a receiving mailbox. The inbox loads active mailboxes that the current staff member owns or has permission to send from, using the TRB domain or addresses in `STAFF_MAIL_FROM_ADDRESSES`. Mailbox administrators retain their existing mailbox permissions. Configure shared identities (such as support and billing) and personal staff identities at `/admin/receiving/settings`; a login email alone does not grant sending access.

The selected mailbox supplies the From name/address, Reply-To address, and signature. Signatures are previewed before sending. Sender identity is recorded with each reply, and email failures are shown separately from saving the ticket message. The default TRB sender remains available for existing workflows. Sender domains must be verified with the email provider, and receiving/webhooks must be configured for email replies to return to tickets. Internal notes never use the sender selector or send email.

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

### Individual user emails

In Admin → Users, choose **Send email** on a user row. Staff with `users_admin` access can write a subject and message and select the same authorized sender mailboxes used for ticket replies, including automatic mailbox signatures. The server reads the recipient from the user account and rejects an address changed since the composer opened. Outgoing messages record the actor, recipient, sender, and provider acceptance status in staff mail; repeated attempts with the same request ID cannot send twice. “Accepted for sending” is provider acceptance, not proof of inbox delivery. After an unconfirmed attempt, use **Check send status** before composing another message.

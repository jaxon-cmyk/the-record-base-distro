# The Record Base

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

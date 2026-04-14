# The Record Base

## Google Drive Compliance Setup

Set these environment variables for the backend:

- `GOOGLE_SERVICE_ACCOUNT_JSON`: the full service-account JSON, or a base64-encoded version of it
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`: `the-record-base@therecordbase.iam.gserviceaccount.com`
- `GOOGLE_DRIVE_COMPLIANCE_FOLDER_ID`: the parent Drive folder ID for tax form storage
- `GOOGLE_APPLICATION_CREDENTIALS`: optional path to a mounted service-account JSON file if you do not want to pass the JSON directly

Share the Drive folder with the service account email above and grant it Editor access.

The backend will create and use these subfolders automatically:

- `Incoming`
- `Verified_Archives`

Uploads stream directly to Google Drive, and the Drive client is built with discovery caching disabled.

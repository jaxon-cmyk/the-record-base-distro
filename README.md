# The Record Base

## Compliance Storage

Tax forms are stored locally on the server under:

- `secure_docs/compliance`

The upload flow renames files to:

- `[User_ID]_[Legal_Name]_TaxForm_[Timestamp]`

The admin interface now includes an owner-only area:

- `Owner Vault`

Only the `owner` role can access that page.

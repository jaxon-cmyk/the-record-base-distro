# The Record Base Mobile

Expo app for The Record Base on-the-go upload hub.

## Goal

This app is the mobile companion for `therecordbase.com`, focused on quick artist workflows:

- Music catalog
- Upload hub
- Content ID
- Bank and royalties
- Awards
- Support

The app should only talk to The Record Base REST API. It should never connect directly to the database.

## Run

```bash
cd mobile
npm install
npm run start
```

## API

Default API base:

```text
https://therecordbase.com/api
```

The API client is ready for mobile bearer tokens:

```text
Authorization: Bearer <token>
```

Until mobile token auth is added on the backend, the login screen will show backend auth errors cleanly.

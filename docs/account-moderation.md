# Account moderation

`/admin/moderation` uses the existing `users_admin` permission. The admin navigation and staff menu expose it as **Moderation**.

- **Warn:** records an action and increments the warning count; sends an in-app account notification without restricting access.
- **Suspend:** applies the existing account ban controls until the selected end date. The existing expiry flow restores access.
- **Permanently ban:** blocks authenticated account access until lifted.
- **Ban account and IP:** permanently bans the selected account and saves an active exact-address rule. Matching accounts are automatically permanently banned on their next authenticated request or token issuance. New registrations from that IP are rejected.
- **Lift account ban:** restores the selected account. Remove its active observed IP rule first to prevent immediate re-enforcement.
- **Remove IP ban:** deactivates a rule; it does not lift account bans already applied.

The screen shows each account's most recent trusted public IP, warning count, current restriction, and most recent 100 Moderation actions. Existing bans from Users remain visible through account status. Existing Users actions and automatic suspension expiry retain their existing history mechanisms.

## IP trust and scope

Enforcement reads `request.client.host`, never raw forwarding headers. Production's `ops/pm2/start-backend.sh` enables Uvicorn proxy handling only for `127.0.0.1`. Keep the trusted proxy allowlist restricted to actual reverse proxies; never set it to `*` on a publicly reachable server. If another proxy is added, verify that the resolved ASGI client address is the real visitor before enabling IP enforcement there.

Only public IPv4/IPv6 addresses are accepted. IPv4-mapped IPv6 is normalized to IPv4. Local, private, multicast, and malformed addresses are ignored rather than risking a ban on the reverse proxy itself. Existing historical raw-header session IPs are not imported as trusted addresses. Addresses start appearing after authenticated activity with this change installed.

An IP match identifies a network address, not a person. Shared networks can cause multiple account bans. The form calls out this impact. Internal staff are exempt from automatic IP bans, owners cannot be moderated, self-moderation is blocked, and only owners can manually moderate other internal staff. A moderator cannot add a ban for their own current IP.

## Storage and access paths

`moderation_ip_bans` uses the normalized IP as MongoDB `_id`, so exact rule lookups use the built-in unique index. Rule creation/removal retains the latest 100 rule events. Users store their last observed IP and most recent 100 moderation events. An atomic conditional update prevents duplicate automatic events for the same rule generation.

Enforcement runs in authenticated account access, shared token issuance, web/mobile refresh, and developer API account resolution. Account bans remain in force from any IP after being applied. Removing a rule stops new automatic bans; reactivating a rule creates a new generation.

## Local verification

Run `.venv-crm312/bin/python -m pytest backend/tests/test_account_moderation.py backend/tests/test_account_ban_expiry.py -q` for isolated database-backed handler tests. Tests use an in-memory database substitute, not a live MongoDB server. Full deployment verification should include the trusted client address and account restriction flow through the actual reverse proxy.

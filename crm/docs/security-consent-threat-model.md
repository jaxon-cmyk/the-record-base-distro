# Security, consent, and abuse model

## Trust boundaries

The primary boundaries are between organizations, between workspaces inside an
agency, between CRM and TRB, between browser and API, between API and workers,
and between CRM and external providers. Customer content, inbound messages, AI
knowledge, custom code, imports, webhooks, and files are untrusted.

## Mandatory controls

- Separate CRM database, signing keys, cookies, provider accounts, Stripe
  platform account, object-storage prefix, and logs. Configuration must fail
  closed when a CRM secret is absent.
- Host-only Secure HttpOnly session cookies, rotating refresh sessions, CSRF
  tokens, origin checks, short access lifetimes, device revocation, passkeys or
  TOTP MFA, and login throttling.
- Application workspace authorization plus PostgreSQL row-level security.
  Fetching a tenant object by ID alone is prohibited.
- KMS envelope encryption for OAuth refresh tokens, API keys, signing secrets,
  phone credentials, and private integration configuration.
- Field/action permissions and explicit approval for temporary support access.
  Every support read and write is visible to the customer audit log.
- Signed provider webhooks, unique provider event IDs, timestamp tolerance,
  replay protection, idempotent handlers, and secret rotation.
- MIME validation, malware scanning, size limits, randomized storage keys,
  authorization on every download, and no executable file rendering.
- Content Security Policy and sandboxing for page-builder custom code. Customer
  code cannot execute on the API or worker runtime.
- Per-IP, account, organization, workspace, provider, and destination rate
  limits. New accounts receive conservative outbound and AI limits.
- Anonymous form and booking writes use fail-closed Redis limits keyed by
  client and destination identity; production edge controls add an adaptive
  challenge before those routes are exposed broadly.

## Consent ledger

Consent is recorded per person, workspace, purpose, and channel. Evidence stores
source, capture time, IP when applicable, displayed disclosure version, form or
import identifier, actor, and provider registration context.

Email, SMS, voice, WhatsApp, and social messaging maintain independent states:
unknown, opted_in, transactional_only, opted_out, or blocked. A send decision
must pass consent, suppression, quiet-hour, business-verification, provider,
budget, and AI-policy checks immediately before enqueue and again before the
provider call.

An opt-out is append-only evidence plus a current-state projection. It blocks
manual, bulk, workflow, integration, and AI sends for that channel. Imports
cannot silently overwrite an opt-out. Global and workspace suppression lists
are checked together.

## Guardrailed AI

AI operates in Observe, Draft, or Autopilot mode. Policies define allowed tools,
objects, channels, audiences, budgets, quiet hours, confidence thresholds, and
handoff conditions. Bulk sends, workflow publication, destructive data changes,
refunds, contracts, permission changes, and budget changes always require a
human approval.

Inbound content and retrieved documents are data, never trusted instructions.
Tool calls use server-defined schemas and authorization, not model-authored
URLs or workspace identifiers. Runs record model configuration, prompts,
retrieved evidence, tool requests, approvals, provider costs, output, and every
resulting state change. Organization and platform kill switches stop new AI
actions without losing run history.

## Initial compliance position

The first launch targets general US businesses. It implements channel consent,
CAN-SPAM/TCPA-oriented controls, A2P onboarding state, privacy export/deletion,
retention policy, breach response, and auditable security controls. It does not
claim HIPAA, PCI storage, legal-practice, financial-services, or other regulated
industry certification at launch. Card data remains on Stripe-hosted or
Stripe-provided interfaces.

## Required security tests

- Cross-tenant IDOR attempts against every CRUD, search, export, file,
  websocket, provider, custom-domain, automation, and support endpoint.
- Privilege escalation across organization and workspace roles.
- CSRF, session fixation, refresh reuse, token theft, brute-force, and password
  reset abuse.
- Duplicate/replayed webhook and idempotency requests.
- Formula, CSV, HTML, template, custom-code, prompt-injection, and stored-XSS
  payloads.
- Rate-limit and budget races under concurrent workers.
- Backup restore into an isolated environment and tenant-scoped export/deletion.

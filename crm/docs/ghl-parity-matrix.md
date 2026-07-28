# Competitive parity matrix

This file is the launch checklist, not a marketing claim. Each row must link to
automated acceptance coverage and be rechecked against current official
HighLevel documentation before invited beta and public launch.

Statuses: `foundation`, `planned`, `in_progress`, `verified`, `blocked`.

| Suite | Public-launch capability | Initial status | CRM advantage required |
|---|---|---:|---|
| Agency | Organizations, client workspaces, roles, SaaS plan resale, white-label domains, rebilling | foundation | Versioned blueprints, drift detection, staged rollout and rollback |
| SaaS billing | Starter/Pro/Agency Checkout, sales-assisted Enterprise, Customer Portal, subscription/invoice reconciliation and owner reporting | in_progress | Versioned entitlements, transparent usage economics and tenant-aware revenue operations |
| CRM data | Contacts, companies, custom fields, tags, smart lists, duplicate management | foundation | Source provenance and reversible bulk merges |
| Custom objects | Definitions, validation, associations, search, reporting and automation | planned | One entity interface across every product suite |
| Sales | Multiple pipelines, opportunities, ownership, scoring, forecasting and tasks | foundation | Explainable scoring and forecast confidence |
| Conversations | Email, SMS/MMS, voice, voicemail, WhatsApp, webchat and supported social messaging | in_progress | SLA queues, collision control, cited AI summaries and workload routing |
| Scheduling | Personal, team, round-robin, service and resource calendars with payments | in_progress | One linked Google calendar now supports free/busy protection and outbound invite write-through. Multiple conflict calendars, inbound/two-way sync, reconnect catch-up, reschedule/cancel, round-robin, resources, and payments remain gated |
| Automation | Visual triggers, actions, branches, waits, goals, webhooks and marketplace steps | in_progress | Deterministic simulation, cost preview, canary, replay and rollback |
| AI | Conversation, voice, knowledge, content, workflow and analytics assistants | planned | Per-action guardrails, approvals, evidence, budgets and kill switches |
| Campaigns | Segments, templates, bulk email/SMS, drip, attribution and suppression | planned | Cross-channel consent enforcement and spend prediction |
| Sites | Websites, funnels, landing pages, forms, surveys, quizzes and A/B tests | in_progress | Canonical schema, accessible output and revision rollback |
| Social and ads | Scheduling, analytics, Meta/Google/LinkedIn connectors and lead intake | planned | Unified attribution and connector health |
| Reputation | Review requests, replies, widgets, analytics and competitor views | planned | Case routing for negative feedback and source-level attribution |
| Commerce | Products, stores, orders, invoices, subscriptions, payments and deposits | planned | CRM-to-delivery lifecycle and transparent merchant economics |
| Documents | Proposals, contracts, templates, acceptance and e-signature | planned | Approval policies and customer portal continuity |
| Client operations | Projects, tickets, files, SOPs, approvals and deliverables | planned | Native end-to-end delivery after an opportunity closes |
| Learning and community | Courses, memberships, events, communities and gamification | planned | Shared identity, billing and support history |
| Affiliates | Offers, links, attribution, commissions and payouts | planned | Explainable multi-touch attribution and dispute history |
| Reporting | Dashboards, scheduled reports, funnels, cohorts, attribution and cross-account rollups | planned | Metric catalog, freshness labels and drill-through to source records |
| Ecosystem | REST API, OAuth apps, webhooks, marketplace and complete export | planned | UI/API parity, event replay and documented data exit |
| Migration | Guided HighLevel import and reversible CSV import | planned | Preview, validation, idempotency, provenance and one-click rollback |
| PWA | Responsive installable web app, notifications and safe offline drafts | foundation | Full core workflow without native app-store dependencies |

## Launch definition

`foundation` rows can support internal development but are not feature-complete.
A suite becomes `verified` only when its end-to-end acceptance journey, tenant
isolation tests, accessibility checks, usage accounting, audit events, export,
and provider-failure behavior all pass in staging.

Public launch requires every row to be `verified`, with no unresolved critical
or high security findings and no provider operating approval outstanding.

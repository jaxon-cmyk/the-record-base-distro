# Data and analytics catalog

## Core ownership

- Organization: subscription owner, agency configuration, global roles,
  blueprint catalog, white-label defaults, and billing responsibility.
- Workspace: isolated business or client location containing operational CRM
  records, integrations, domains, usage budgets, and branding overrides.
- Membership: user-to-organization/workspace relationship with role and custom
  permission grants.

## Operational domains

- Identity: users, sessions, passkeys, MFA methods, invitations and support
  access grants.
- CRM: contacts, contact points, companies, tags, custom fields, object
  definitions, custom records, associations, smart lists and merge history.
- Sales: pipelines, stages, opportunities, products, tasks, notes, activities,
  scoring signals and forecasts.
- Communications: conversations, participants, messages, calls, recordings,
  templates, queues, assignments, consent and suppression.
- Scheduling: calendars, availability rules, resources, appointments, guests,
  reminders, deposits and external-calendar mappings.
- Automation and AI: definitions, immutable versions, runs, steps, approvals,
  dead letters, AI policies, knowledge sources, evidence and costs.
- Acquisition: sites, pages, blocks, funnels, forms, submissions, surveys,
  quizzes, campaigns, social posts, ads, reviews and attribution touches.
- Commerce: connected accounts, customers, products, prices, orders, invoices,
  subscriptions, transactions, refunds, coupons, loyalty and gift cards.
- Delivery: projects, milestones, deliverables, tickets, files, approvals, SOPs,
  courses, memberships, communities, events and affiliates.
- Platform: integrations, domains, API clients, keys, webhook endpoints,
  webhook deliveries, usage meters, rates, budgets, audit events and outbox.

## Governed metrics

Every displayed metric has a stable key, owner, description, source events,
formula, timezone behavior, freshness target, dimensions, and version.
Dashboards display freshness and link aggregate values to contributing source
records when permission allows.

Initial metric groups are:

- acquisition: visitors, submissions, qualified leads, source and campaign;
- sales: pipeline value, stage conversion, velocity, win rate and forecast;
- engagement: delivery, reply, appointment, call and opt-out rates;
- operations: queue age, SLA attainment, project cycle time and workload;
- commerce: gross volume, collected revenue, refunds, recurring revenue and
  outstanding balance;
- retention: repeat purchase, cohort activity, churn and reputation trend;
- agency: workspace adoption, margin, provider spend, plan revenue and risk;
- platform: latency, errors, workflow lag, provider health and cost anomalies.

## Event contract

Analytical events are immutable and include event ID, event type and version,
occurred/received timestamps, organization/workspace, actor type and ID, entity
references, source, correlation/causation IDs, consent context when applicable,
and a versioned payload. Sensitive values are excluded or tokenized before
analytics ingestion.

Operational corrections emit compensating events; they do not rewrite history.
Metric changes create a new catalog version so reports remain reproducible.


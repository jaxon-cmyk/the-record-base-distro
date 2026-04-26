# The Record Base - Product Requirements Document

## Original Problem Statement
Build a complete, professional music distribution platform called "The Record Base" matching DistroKid's feature set with superior team collaboration and "Custom Label" branding.

## Architecture
- **Backend**: FastAPI + MongoDB + JWT Authentication
- **Frontend**: React + Tailwind CSS + Shadcn UI + Framer Motion
- **Theme**: Spotify Matte Black (#0a0a0a) + Electric Blue (#0070f3)
- **Fonts**: Unbounded (headings), Manrope (body), JetBrains Mono (code)

## User Personas
1. **Independent Artist** - Solo musicians releasing their first tracks
2. **Label Owner** - Runs a label with team management and royalty splits
3. **Label Manager** - Manages releases but no bank access
4. **Team Artist** - Creates drafts for label approval
5. **Admin/Owner (Jaxon)** - Full platform control

## Core Requirements
- [x] Public Pages: Home, Pricing, Login, Signup
- [x] Onboarding: Plan Selection, Profile Setup
- [x] Dashboard: Streaming stats, Wallet summary
- [x] Upload Engine: 5-step wizard (Metadata, Artists, Codes, Assets, Credits)
- [x] Music Catalog: Status badges, search, filters
- [x] Release Scheduling: Calendar and planning views
- [x] Bulk Release Upload: CSV intake and batch processing
- [x] Bank: Royalty management, withdrawals (Label Owner only)
- [x] Tools: OAC Request, Fixer Tool, The Vault
- [x] Team: Role-based invitations
- [x] Partner Flow: Application and admin review
- [x] Support: Ticket system
- [x] Admin Queue: Release approval/rejection
- [x] Admin Partners: Partner application review
- [x] Admin Tickets: Support dashboard
- [x] Admin Export: Too Lost CSV Generator with branding injection
- [x] Payments: Stripe checkout, subscriptions, and payment success handling
- [x] Email Notifications: Release, billing, invite, support, and partner workflow emails

## What's Been Implemented (April 7, 2026)
- Complete backend API with 20+ endpoints
- JWT authentication with role-based access
- Admin user seeding (jaxon@therecordbase.com)
- All frontend pages and routes
- Responsive design for mobile/desktop
- Custom label branding (P-Line, C-Line)
- CSV export with YouTube branding injection
- Real file uploads for release media, bulk intake, and encrypted compliance docs
- Stripe-backed billing and checkout flows are live
- Transactional emails are live for workflow updates and receipts

## Prioritized Backlog
### P0 (Critical)
- [ ] Real streaming analytics integration

### P1 (High)
- [ ] User profile settings page
- [ ] Dark/Light theme toggle

### P2 (Medium)
- [ ] Password reset flow
- [ ] Additional upload storage hardening for production scale

### P3 (Low)
- [ ] Optional UX polish for calendar and bulk upload flows

## Next Tasks
1. Build analytics dashboard with real data
2. Polish the existing email templates so they all carry the same support and brand footer
3. Harden upload storage for larger production workloads if needed

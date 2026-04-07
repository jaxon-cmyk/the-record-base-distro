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
- [x] Bank: Royalty management, withdrawals (Label Owner only)
- [x] Tools: OAC Request, Fixer Tool, The Vault
- [x] Team: Role-based invitations
- [x] Support: Ticket system
- [x] Admin Queue: Release approval/rejection
- [x] Admin Partners: Partner application review
- [x] Admin Tickets: Support dashboard
- [x] Admin Export: Too Lost CSV Generator with branding injection

## What's Been Implemented (April 7, 2026)
- Complete backend API with 20+ endpoints
- JWT authentication with role-based access
- Admin user seeding (jaxon@therecordbase.com)
- All frontend pages and routes
- Responsive design for mobile/desktop
- Custom label branding (P-Line, C-Line)
- CSV export with YouTube branding injection
- **File uploads are MOCKED** (EMERGENT_LLM_KEY not set)

## Prioritized Backlog
### P0 (Critical)
- [ ] Add EMERGENT_LLM_KEY for real file uploads

### P1 (High)
- [ ] Email notifications for release status changes
- [ ] Stripe integration for payments
- [ ] Real streaming analytics integration

### P2 (Medium)
- [ ] Partner application form on signup
- [ ] Password reset flow
- [ ] User profile settings page

### P3 (Low)
- [ ] Dark/Light theme toggle
- [ ] Release scheduling calendar view
- [ ] Bulk release upload

## Next Tasks
1. Set EMERGENT_LLM_KEY for file storage
2. Implement payment integration for subscriptions
3. Add email notifications
4. Build analytics dashboard with real data

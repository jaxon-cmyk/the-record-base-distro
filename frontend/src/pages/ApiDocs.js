import { Link } from 'react-router-dom';
import { useState } from 'react';
import { ArrowRight, CheckCircle2, Copy, Database, KeyRound, LockKeyhole, Server, ShieldCheck, Smartphone } from 'lucide-react';
import { PublicPageShell } from '../components/PublicPageShell';
import { Button } from '../components/ui/button';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const API_BASE_URL = 'https://therecordbase.com/api';

const authFlow = [
  {
    title: 'Log in',
    method: 'POST',
    path: '/mobile/auth/login',
    note: 'Send email and password. Store the returned access token and refresh token securely.',
  },
  {
    title: 'Attach bearer token',
    method: 'HEADER',
    path: 'Authorization: Bearer ACCESS_TOKEN',
    note: 'Every protected mobile endpoint needs this header.',
  },
  {
    title: 'Refresh session',
    method: 'POST',
    path: '/mobile/auth/refresh',
    note: 'Use the refresh token when the short-lived access token expires.',
  },
];

const endpointGroups = [
  {
    title: 'Authentication',
    icon: KeyRound,
    endpoints: [
      ['POST', '/mobile/auth/login', 'Create an access token and refresh token.'],
      ['GET', '/mobile/auth/me', 'Return the signed-in user profile.'],
      ['POST', '/mobile/auth/refresh', 'Rotate tokens with a refresh token.'],
      ['POST', '/mobile/auth/logout', 'Invalidate the refresh token.'],
    ],
  },
  {
    title: 'Dashboard and Catalog',
    icon: Smartphone,
    endpoints: [
      ['GET', '/mobile/dashboard', 'Mobile dashboard summary and recent releases.'],
      ['GET', '/mobile/releases', 'Scoped release list for the signed-in account.'],
      ['GET', '/mobile/releases/{release_id}', 'Open one scoped release.'],
      ['POST', '/mobile/releases', 'Create a draft release.'],
      ['PATCH', '/mobile/releases/{release_id}', 'Update a draft or editable release.'],
      ['POST', '/mobile/releases/{release_id}/submit', 'Submit a release for review.'],
    ],
  },
  {
    title: 'Uploads',
    icon: Database,
    endpoints: [
      ['POST', '/mobile/releases/{release_id}/artwork', 'Upload release artwork with multipart/form-data.'],
      ['POST', '/mobile/releases/{release_id}/tracks/{track_number}/audio', 'Upload track audio with multipart/form-data.'],
    ],
  },
  {
    title: 'Analytics and Money',
    icon: Server,
    endpoints: [
      ['GET', '/mobile/analytics/streams', 'Stream and earnings overview.'],
      ['GET', '/mobile/analytics/releases/{release_id}', 'Release-level stream and revenue summary.'],
      ['GET', '/mobile/bank/summary', 'Wallet, payouts, transactions, and payout profile summary.'],
      ['GET', '/mobile/bank/transactions', 'Bank transaction list.'],
      ['GET', '/mobile/bank/payouts', 'Payout request list.'],
    ],
  },
  {
    title: 'Artist Tools',
    icon: ShieldCheck,
    endpoints: [
      ['GET', '/mobile/awards', 'Artist awards and badge center data.'],
      ['PATCH', '/mobile/awards/{award_id}/display', 'Toggle public award visibility.'],
      ['GET', '/mobile/content-id', 'Content ID applications and accepted tracks.'],
      ['GET', '/mobile/notifications', 'Recent account notifications.'],
      ['PATCH', '/mobile/notifications/{notification_id}/read', 'Mark a notification as read.'],
    ],
  },
  {
    title: 'Support',
    icon: LockKeyhole,
    endpoints: [
      ['GET', '/mobile/support/tickets', 'List the signed-in account support tickets.'],
      ['POST', '/mobile/support/tickets', 'Create a support ticket.'],
      ['GET', '/mobile/support/tickets/{ticket_id}', 'Open one support ticket.'],
      ['POST', '/mobile/support/tickets/{ticket_id}/reply', 'Reply to a support ticket.'],
    ],
  },
];

const integrationNotes = [
  'Use /api/mobile/* for Base44, FlutterFlow, Expo, and other app builders. Do not use the web/admin /api/releases endpoint for artist-facing apps.',
  'Mobile release endpoints are scoped to the signed-in account. Label owners and label managers can see their label/team catalog.',
  'Preview builders such as Base44 may need their preview origin added to CORS before browser requests will work.',
  'Never hard-code a user token into an app. Tokens should come from the login response for the person using the app.',
];

function CodeBlock({ children }) {
  return (
    <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/50 p-4 text-xs leading-6 text-gray-200">
      <code>{children}</code>
    </pre>
  );
}

function ApiDocsPreview() {
  return (
    <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">External API</p>
          <h2 className="mt-2 font-unbounded text-2xl text-white">Bearer-token access for mobile builders</h2>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
          <Server className="h-5 w-5 text-[#66a8ff]" />
        </div>
      </div>
      <div className="mt-6 space-y-3">
        {authFlow.map((step) => (
          <div key={step.title} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold text-white">{step.title}</h3>
              <span className="rounded-full border border-[#66a8ff]/25 bg-[#0070f3]/10 px-3 py-1 text-[11px] font-semibold text-[#c7ddff]">
                {step.method}
              </span>
            </div>
            <p className="mt-2 font-mono text-xs text-[#9cc7ff]">{step.path}</p>
            <p className="mt-2 text-sm leading-6 text-gray-400">{step.note}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ApiDocs() {
  const [copiedBaseUrl, setCopiedBaseUrl] = useState(false);

  useDocumentMeta({
    title: 'API Docs | The Record Base',
    description: 'Developer documentation for connecting mobile apps, Base44, FlutterFlow, and external clients to The Record Base API.',
    canonicalPath: '/api-docs',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'API Docs', path: '/api-docs' },
    ]),
  });

  const copyBaseUrl = async () => {
    if (!navigator?.clipboard) return;
    await navigator.clipboard.writeText(API_BASE_URL);
    setCopiedBaseUrl(true);
    window.setTimeout(() => setCopiedBaseUrl(false), 1600);
  };

  return (
    <PublicPageShell
      eyebrow="Developer docs"
      title={<>The Record Base API for mobile and app builders.</>}
      description="Use these endpoints when connecting Base44, FlutterFlow, Expo, or any mobile app to the real TRB backend. This page documents the artist-facing mobile API, auth flow, and safe integration rules."
      primaryCta={{ to: '/login', label: 'Log In' }}
      secondaryCta={{ to: '/developer', label: 'Apply for a Key' }}
      navLinks={[
        { to: '/developer', label: 'Developer' },
        { to: '/product-suite', label: 'Product Suite' },
        { to: '/stores', label: 'Stores' },
      ]}
      heroAside={<ApiDocsPreview />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Base URL</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Connect to production.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              All routes below are relative to the production API base URL. Protected routes require a bearer token from the mobile login endpoint.
            </p>
          </div>
          <div className="space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500">API base</p>
                <p className="mt-1 font-mono text-sm text-white">{API_BASE_URL}</p>
              </div>
              <Button type="button" variant="outline" onClick={copyBaseUrl} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <Copy className="mr-2 h-4 w-4" />
                {copiedBaseUrl ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <CodeBlock>{`Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json`}</CodeBlock>
          </div>
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Auth example</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Start every app session with mobile login.</h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <CodeBlock>{`POST ${API_BASE_URL}/mobile/auth/login

{
  "email": "artist@example.com",
  "password": "artist-password"
}`}</CodeBlock>
            <CodeBlock>{`{
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "bearer",
  "expires_in": 3600,
  "user": {
    "email": "artist@example.com",
    "artist_name": "Artist Name"
  }
}`}</CodeBlock>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Endpoint map</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Use the mobile API for artist-facing apps.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            These routes return app-friendly JSON and keep release data scoped to the signed-in account.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          {endpointGroups.map((group) => {
            const Icon = group.icon;
            return (
              <article key={group.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#66a8ff]/20 bg-[#0070f3]/10">
                    <Icon className="h-5 w-5 text-[#66a8ff]" />
                  </div>
                  <h3 className="font-unbounded text-xl text-white">{group.title}</h3>
                </div>
                <div className="mt-5 divide-y divide-white/10">
                  {group.endpoints.map(([method, path, description]) => (
                    <div key={`${method}-${path}`} className="grid gap-2 py-4 sm:grid-cols-[88px_1fr]">
                      <span className="w-fit rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-bold text-white">
                        {method}
                      </span>
                      <div>
                        <p className="break-all font-mono text-sm text-[#9cc7ff]">{path}</p>
                        <p className="mt-1 text-sm leading-6 text-gray-400">{description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Integration rules</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">The important stuff for Base44 and mobile apps.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              These rules keep the app connected to TRB instead of accidentally creating a separate backend or showing the wrong account data.
            </p>
          </div>

          <div className="grid gap-3">
            {integrationNotes.map((note) => (
              <div key={note} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-surface p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-300" />
                <p className="text-sm leading-6 text-gray-300">{note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_58%)] p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/25 bg-[#0070f3]/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#c7ddff]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Security note
              </div>
              <h2 className="font-unbounded text-3xl font-black text-white">Do not share production tokens in prompts or screenshots.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                App builders should save tokens in their secure auth/session storage and call the API with the current user token. If a preview app leaks a token, log out or rotate it.
              </p>
            </div>
            <Link to="/contact">
              <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Get API Help
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}

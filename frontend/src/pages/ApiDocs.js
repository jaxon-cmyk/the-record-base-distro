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
    title: 'Developer API key',
    method: 'HEADER',
    path: 'Authorization: Bearer trb_test_...',
    note: 'Test keys use isolated sandbox releases and assets. They cannot deliver to stores. Live keys use the production workflow.',
  },
  {
    title: 'User-session login',
    method: 'POST',
    path: '/mobile/auth/login',
    note: 'Use email/password login only for mobile apps where the account holder signs in directly.',
  },
  {
    title: 'Scoped access',
    method: 'HEADER',
    path: 'X-API-Key: trb_live_...',
    note: 'API keys are scoped to the same Record Base account and can be deleted at any time.',
  },
];

const endpointGroups = [
  {
    title: 'Developer Account',
    icon: KeyRound,
    endpoints: [
      ['GET', '/v1/account', 'Return the API key account profile.'],
      ['GET', '/developer/me', 'List your developer keys from the signed-in web account.'],
      ['POST', '/developer/keys', 'Create a test or live API key from the web session.'],
      ['POST', '/developer/keys/{key_id}/revoke', 'Delete one of your keys so it stops working.'],
      ['GET', '/developer/delivery-webhooks', 'List endpoints using the signed-in account session, not a developer API key.'],
      ['POST', '/developer/delivery-webhooks', 'The Label account owner registers a public HTTPS endpoint using the signed-in account session. Save the signing secret shown once. Live release changes emit delivery.status events; sandbox releases do not emit delivery webhooks.'],
      ['DELETE', '/developer/delivery-webhooks/{webhook_id}', 'Disable an endpoint using the signed-in account session.'],
    ],
  },
  {
    title: 'Music Library',
    icon: Smartphone,
    endpoints: [
      ['GET', '/v1/releases', 'List releases in the key owner’s library.'],
      ['POST', '/v1/releases', 'Create a draft release in that library.'],
      ['GET', '/v1/releases/{release_id}', 'Poll one release for its current status while webhook delivery is pending or unavailable.'],
      ['PATCH', '/v1/releases/{release_id}', 'Update a draft or editable release.'],
      ['POST', '/v1/releases/{release_id}/submit', 'Submit a live release for review if automatic submission is waiting for requirements, or record a sandbox-only test submission with a test key.'],
    ],
  },
  {
    title: 'Uploads',
    icon: Database,
    endpoints: [
      ['POST', '/v1/releases/{release_id}/artwork', 'Upload artwork with multipart/form-data.'],
      ['POST', '/v1/releases/{release_id}/tracks/{track_number}/audio', 'Upload track audio with multipart/form-data.'],
    ],
  },
  {
    title: 'Analytics and Money',
    icon: Server,
    endpoints: [
      ['GET', '/v1/analytics/streams', 'Stream and earnings overview.'],
      ['GET', '/v1/analytics/releases/{release_id}', 'Release-level stream and revenue summary.'],
      ['GET', '/v1/bank/summary', 'Wallet, payouts, transactions, and payout profile summary.'],
      ['GET', '/v1/bank/transactions', 'Bank transaction list.'],
      ['GET', '/v1/bank/payouts', 'Payout request list.'],
      ['GET', '/v1/billing/summary', 'Billing plan and subscription summary.'],
    ],
  },
  {
    title: 'Artist Tools and Sites',
    icon: ShieldCheck,
    endpoints: [
      ['GET', '/v1/awards', 'Artist awards and badge center data.'],
      ['PATCH', '/v1/awards/{award_id}/display', 'Toggle public award visibility.'],
      ['GET', '/v1/content-id', 'Content ID applications and accepted tracks.'],
      ['POST', '/v1/content-id/applications', 'Create a Content ID application.'],
      ['POST', '/v1/content-id/disputes', 'Create a Content ID dispute request.'],
      ['GET/PUT', '/v1/artist-site', 'Read or update the artist site configuration.'],
      ['GET/PUT', '/v1/label-site', 'Read or update the label site configuration.'],
      ['GET', '/v1/team', 'Read team members and pending invites.'],
    ],
  },
  {
    title: 'Support and Video',
    icon: LockKeyhole,
    endpoints: [
      ['GET', '/v1/support/tickets', 'List account support tickets.'],
      ['POST', '/v1/support/tickets', 'Create a support ticket.'],
      ['GET', '/v1/support/tickets/{ticket_id}', 'Open one support ticket.'],
      ['POST', '/v1/support/tickets/{ticket_id}/reply', 'Reply to a support ticket.'],
      ['GET', '/v1/vevo/channel-signups/me', 'Return TRB Managed Channel signup status.'],
      ['POST', '/v1/vevo/channel-signups', 'Submit a paid TRB Managed Channel request.'],
      ['POST', '/v1/tools/youtube-oac-request', 'Create a YouTube OAC support request.'],
    ],
  },
];

const mobileSessionEndpoints = [
  ['POST', '/mobile/auth/login', 'Create a user access token and refresh token.'],
  ['GET', '/mobile/auth/me', 'Return the signed-in mobile user profile.'],
  ['POST', '/mobile/auth/refresh', 'Rotate mobile user tokens.'],
  ['POST', '/mobile/auth/logout', 'Invalidate the mobile refresh token.'],
  ['GET/POST/PATCH', '/mobile/releases*', 'User-session release library, upload, and submit routes.'],
  ['GET/POST', '/mobile/support/tickets*', 'User-session support ticket routes.'],
];

const integrationNotes = [
  'Use /api/v1/* with API keys for server-to-server integrations. Use /api/mobile/* only when a user signs in inside a mobile app.',
  'Developer API keys are scoped to the owning Record Base account. They do not grant admin access.',
  'Preview builders such as Base44 may need their preview origin added to CORS before browser requests will work.',
  'Uploads create draft releases in the account library and still go through TRB review before distribution.',
];

const scopes = [
  ['account:read', 'Read account profile and key context.'],
  ['releases:read', 'List and open releases in the account library.'],
  ['releases:write', 'Create and update draft/editable releases.'],
  ['uploads:write', 'Upload artwork and audio files.'],
  ['releases:submit', 'Submit completed releases for TRB review.'],
  ['analytics:read', 'Read streams and earnings summaries.'],
  ['bank:read', 'Read bank summary, transactions, and payout requests.'],
  ['support:read / support:write', 'Read, create, and reply to support tickets.'],
  ['awards:read / awards:write', 'Read awards and update public display settings.'],
  ['content_id:read / content_id:write', 'Read Content ID status and create applications/disputes.'],
  ['sites:read / sites:write', 'Read and update artist or label site settings.'],
  ['team:read', 'Read team members and pending invites.'],
  ['vevo:read / vevo:write', 'Read and submit TRB Managed Channel requests.'],
  ['billing:read', 'Read billing summary only.'],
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
      secondaryCta={{ to: '/developer', label: 'Get API Key' }}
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
              All routes below use this API base URL. Developer keys authenticate /v1 routes; /developer routes require the signed-in account session. Test keys keep release metadata and assets in an isolated sandbox and cannot deliver to stores. The sandbox does not generate placeholder UPCs or ISRCs. Live keys use the production workflow. Label accounts receive 100,000 API requests per UTC calendar month across test and live keys; requests above the allowance return 429.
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
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Auth modes</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Choose API keys or user-session login.</h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <CodeBlock>{`# Developer-key auth for /v1 endpoints
curl ${API_BASE_URL}/v1/account \\
  -H "Authorization: Bearer trb_test_your_key"`}</CodeBlock>
            <CodeBlock>{`# User-session auth for mobile app builders
POST ${API_BASE_URL}/mobile/auth/login

{
  "email": "artist@example.com",
  "password": "artist-password"
}`}</CodeBlock>
          </div>
          <p className="mt-5 text-sm leading-7 text-gray-400">Register delivery webhooks in the signed-in Developer Portal. A trb_test_ or trb_live_ key cannot authenticate /developer/delivery-webhooks.</p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Upload quickstart</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Upload songs to your own TRB library.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            These calls create a draft in the API key owner’s library and attach artwork and audio. Once the live draft has its required assets and passes submission validation, TRB submits it to Staff Queue automatically. The submit endpoint remains available if more details are added later. Staff must approve every release before distribution.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <CodeBlock>{`curl -X POST ${API_BASE_URL}/v1/releases \\
  -H "Authorization: Bearer trb_test_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Midnight Demo",
    "primary_artists": ["Artist Name"],
    "release_date": "2026-06-19",
    "genre": "Hip-Hop/Rap",
    "language": "EN",
    "tracks": [
      {
        "title": "Midnight Demo",
        "primary_artists": ["Artist Name"],
        "track_number": 1,
        "explicit": false
      }
    ]
  }'`}</CodeBlock>
          <CodeBlock>{`curl -X POST ${API_BASE_URL}/v1/releases/{release_id}/artwork \\
  -H "Authorization: Bearer trb_test_your_key" \\
  -F "file=@cover-art.png"

curl -X POST ${API_BASE_URL}/v1/releases/{release_id}/tracks/1/audio \\
  -H "Authorization: Bearer trb_test_your_key" \\
  -F "file=@song.wav"`}</CodeBlock>
          <CodeBlock>{`curl -X PATCH ${API_BASE_URL}/v1/releases/{release_id} \\
  -H "Authorization: Bearer trb_test_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{"sublabel_name": "My Imprint", "c_line": "© 2026 My Label", "p_line": "℗ 2026 My Label"}'`}</CodeBlock>
          <p className="text-sm text-gray-400">Test keys use the explicit sandbox submit call below. Live keys submit automatically once the draft passes validation; use this call only if the API reports it is still waiting for requirements.</p>
          <CodeBlock>{`curl -X POST ${API_BASE_URL}/v1/releases/{release_id}/submit \\
  -H "Authorization: Bearer trb_test_your_key"`}</CodeBlock>
        </div>

        <div className="mt-6 rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-300">
            Artwork accepts JPG, JPEG, PNG, or WebP up to 15MB. Audio accepts WAV, MP3, FLAC, or M4A up to 1GB per track.
        </div>
        <div className="mt-6 rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-300">
          <h3 className="text-lg font-semibold text-white">Release payload contract</h3>
          <p className="mt-3">POST requires <code>title</code>, <code>genre</code>, <code>language</code>, and <code>release_date</code> at the JSON schema level. Other metadata and uploaded assets are required before live submission. PATCH accepts draft changes and may trigger review for an already submitted release. When changing <code>tracks</code>, send the complete array; track numbers are assigned from its order.</p>
          <p className="mt-3"><strong>Release fields:</strong> <code>title</code>, <code>genre</code>, <code>secondary_genre</code>, <code>language</code>, <code>release_date</code>, <code>release_time</code>, <code>release_timezone</code>, <code>release_format</code>, <code>release_version</code>, <code>license_type</code>, <code>license_info</code>, <code>territories</code>, <code>primary_artists</code>, <code>producers</code>, <code>credits</code>, <code>songwriter_names</code>, <code>tracks</code>, <code>sublabel_name</code>, <code>upc</code>, <code>isrc</code>, <code>is_transfer</code>, <code>original_release_date</code>, <code>original_upc</code>, <code>original_isrc</code>, <code>p_line</code>, <code>c_line</code>, <code>is_cover_song</code>, <code>cover_song_license_requested</code>, <code>rights_certified</code>, <code>explicit</code>, <code>is_explicit</code>, <code>is_instrumental</code>, <code>spotify_uri</code>, <code>apple_uri</code>, <code>collaborator_splits</code>, <code>social_media_sound_pack</code>, <code>social_media_sound_pack_rights_confirmed</code>, <code>apple_motion_artwork_enabled</code>, <code>delivery_store_mode</code>, <code>selected_delivery_stores</code>, <code>additional_delivery_services</code>, <code>additional_delivery_rights_confirmations</code>, <code>assigned_artist_key</code>, <code>assigned_artist_name</code>, <code>internal_notes</code>, <code>submitter_review_notes</code>, <code>vevo_channel_action</code>, <code>vevo_channel_reference</code>, <code>video_beta_acknowledged</code>, <code>marketing_settings</code>, <code>upload_mode</code>, and <code>save_as_draft</code>. POST additionally accepts <code>priority_release_requested</code>, <code>is_new_artist</code>, <code>instagram_handle</code>, <code>tiktok_handle</code>, <code>import_source</code>, and <code>vevo_channel_review_status</code>. PATCH additionally accepts <code>defer_review_submission</code>.</p>
          <p className="mt-3"><strong>Track fields:</strong> <code>title</code>, <code>id</code>, <code>version</code>, <code>isrc</code>, <code>iswc</code>, <code>primary_artists</code>, <code>featured_artists</code>, <code>credits</code>, <code>songwriter_names</code>, <code>producers</code>, <code>remixers</code>, <code>genre</code>, <code>secondary_genre</code>, <code>language</code>, <code>explicit</code>, <code>is_instrumental</code>, <code>clean_version</code>, <code>lyrics</code>, and <code>tiktok_start_time</code>. Every track needs <code>title</code> and <code>primary_artists</code>. A credit uses <code>{'{"name":"Writer Name","role":"Composer"}'}</code>; use <code>Lyricist</code> or <code>Producer</code> for those roles. Put featured artists in each track’s <code>featured_artists</code> array. Per-track language uses <code>language</code>, and TikTok preview time uses <code>tiktok_start_time</code> in <code>MM:SS</code> format.</p>
          <p className="mt-3"><strong>Existing codes:</strong> <code>upc</code> is release-level and <code>tracks[].isrc</code> is recording-level. Supply them in POST or draft PATCH. UPC must be 8, 12, 13, or 14 digits without separators; send it as a string to preserve leading zeroes. ISRC must use <code>CCXXXYYNNNNN</code> without separators. Transfers also require <code>original_release_date</code>, <code>original_upc</code>, and <code>original_isrc</code>.</p>
          <p className="mt-3"><strong>Unsupported names:</strong> <code>label_name</code>, <code>copyright_year</code>, <code>copyright_c_holder</code>, <code>copyright_p_holder</code>, <code>copyright_p_year</code>, <code>contains_covers</code>, <code>is_compilation</code>, <code>preview_start_time</code>, <code>audio_language</code>, <code>presale_date</code>, <code>pre_order_date</code>, <code>subgenre</code>, <code>imprint_label_name</code>, <code>contributors</code>, and <code>preorder_date</code> for DSP delivery. Use <code>sublabel_name</code>, full <code>c_line</code>/<code>p_line</code>, <code>is_cover_song</code>, <code>release_format</code>, <code>tracks[].tiktok_start_time</code>, <code>tracks[].language</code>, <code>secondary_genre</code>, and <code>credits</code> where appropriate. Custom imprint and copyright lines depend on plan permissions.</p>
          <p className="mt-3">Developer API writes return 422 for unsupported release or track field names, invalid UPC/ISRC/date/language values, and release-level guests or remixers. Put guests and remixers on their tracks. A pre-order date is not currently delivered by this API and is rejected. <code>generate_codes</code> and release-level AI summary fields are also rejected; AI disclosure belongs on each track. Sandbox submission checks rights, writer credits, transfer codes, artwork, and audio for every track. Live cover releases require the cover licensing checkout before review. Read the saved draft with GET before submitting.</p>
          <details className="mt-4"><summary className="cursor-pointer font-semibold text-white">Transfer release POST and PATCH examples</summary>
            <p className="mt-3">POST <code>/v1/releases</code> with an existing UPC and ISRC:</p>
            <CodeBlock>{JSON.stringify({title:'River Lights',genre:'Afrobeats',secondary_genre:'Pop',language:'English',release_date:'2026-12-04',release_timezone:'Africa/Lagos',release_format:'Single',territories:['Worldwide'],primary_artists:[{name:'Example Artist',isNewArtist:false}],sublabel_name:'Example Imprint',is_transfer:true,original_release_date:'2024-06-14',original_upc:'012345678905',original_isrc:'NGABC2400001',upc:'012345678905',p_line:'℗ 2024 Example Rights Holder',c_line:'© 2024 Example Rights Holder',rights_certified:true,save_as_draft:true,tracks:[{title:'River Lights',isrc:'NGABC2400001',primary_artists:['Example Artist'],featured_artists:['Guest Artist'],language:'Yoruba',explicit:false,credits:[{name:'Example Composer',role:'Composer'},{name:'Example Lyricist',role:'Lyricist'},{name:'Example Producer',role:'Producer'}],tiktok_start_time:'00:30'}]},null,2)}</CodeBlock>
            <p className="mt-3">PATCH <code>/v1/releases/{'{release_id}'}</code> while the release is a draft. Include the full track list whenever changing a track:</p>
            <CodeBlock>{JSON.stringify({secondary_genre:'Pop',c_line:'© 2024 Example Rights Holder',p_line:'℗ 2024 Example Rights Holder',tracks:[{title:'River Lights',isrc:'NGABC2400001',primary_artists:['Example Artist'],featured_artists:['Guest Artist'],language:'Yoruba',credits:[{name:'Example Composer',role:'Composer'},{name:'Example Lyricist',role:'Lyricist'},{name:'Example Producer',role:'Producer'}]}]},null,2)}</CodeBlock>
          </details>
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
        <div className="mt-6 rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-300">
          <p>Delivery webhooks send the single event type <code>delivery.status</code> automatically for live release status changes. Verify <code>X-TRB-Signature</code> as sha256=HMAC-SHA256(signing secret, <code>X-TRB-Timestamp</code> + "." + raw JSON body). Respond with 2xx and deduplicate using <code>X-TRB-Event-Id</code>. Failed deliveries receive up to 10 attempts total, with exponential delays starting at approximately 60 seconds and capped at one hour. Delivery is asynchronous, so poll the release endpoint while waiting.</p>
          <p className="mt-3">TRB performs release review and may run ACRCloud and SH Labs checks when configured. Neither provider integration nor a fingerprint result is required in your release payload. The 100,000 requests/month allowance does not specify a guaranteed per-minute upload, concurrency, or burst capacity; handle 429 responses with backoff.</p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Scopes</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Grant only what the integration needs.</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {scopes.map(([scope, description]) => (
            <div key={scope} className="rounded-2xl border border-white/10 bg-surface p-4">
              <p className="font-mono text-sm text-[#9cc7ff]">{scope}</p>
              <p className="mt-2 text-sm leading-6 text-gray-400">{description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Mobile sessions</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Use `/mobile` when the user signs in.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              Mobile routes use the artist’s own email/password session. For server-side integrations, use `/v1` and a developer API key instead.
            </p>
          </div>
          <div className="divide-y divide-white/10 rounded-3xl border border-white/10 bg-surface p-6">
            {mobileSessionEndpoints.map(([method, path, description]) => (
              <div key={`${method}-${path}`} className="grid gap-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-[116px_1fr]">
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
                App builders should save keys and tokens in secure storage. If a key leaks, delete it from the Developer page and create a new one.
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

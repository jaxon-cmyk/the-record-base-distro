import { useState, useEffect } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { normalizeExternalUrl } from '../../lib/utils';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import {
  Users, Loader2, CheckCircle2, XCircle, Instagram,
  Music2, Youtube, Globe, Building2, Briefcase, Crown, Search
} from 'lucide-react';
import { motion } from 'framer-motion';

const planConfig = {
  partner: { label: 'Partner', color: 'text-purple-400', bg: 'bg-purple-500/20', icon: Users },
  manager: { label: 'Artist+', color: 'text-cyan-400', bg: 'bg-cyan-500/20', icon: Briefcase },
  enterprise: { label: 'Enterprise', color: 'text-amber-400', bg: 'bg-amber-500/20', icon: Crown },
};

function formatDate(value) {
  if (!value) return 'Unknown';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString();
}

function formatValue(value, fallback = 'Not provided') {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString();
  return String(value);
}

function EnterpriseRequestPanel({ app, actionLoading, onApprove, onReject }) {
  const instagramUrl = normalizeExternalUrl('instagram', app.instagram);
  const spotifyUrl = normalizeExternalUrl('spotify', app.spotify);
  const youtubeUrl = normalizeExternalUrl('youtube', app.youtube);
  const websiteUrl = normalizeExternalUrl('website', app.website);
  const seatContacts = Array.isArray(app.seat_contacts) ? app.seat_contacts : [];
  const termsAccepted = Boolean(app.terms_accepted);
  const extraSeats = Math.max((Number(app.seat_count) || seatContacts.length || 0) - 10, 0);
  const priceEstimate = 100 + (extraSeats * 2);
  const isDemoRequest = (app.intake_type || '').toLowerCase() === 'demo' || (!termsAccepted && seatContacts.length === 0);

  const requestRows = [
    ['Contact Name', app.contact_name || app.admin_1_name || app.user_name],
    ['Contact Email', app.contact_email || app.admin_1_email || app.user_email],
    ['Contact Role', app.contact_role],
    ['Contact Phone', app.contact_phone],
    ['Company', app.company_name],
    ['Website', app.website],
    ['Primary Genre', app.primary_genre],
    ['Top Artist Link', app.top_artist_link],
    ['Catalog Size', app.catalog_size],
    ['Team Size', app.team_size],
    ['Roster Size', app.roster_size],
    ['Seat Count', app.seat_count ?? seatContacts.length],
    ['Monthly Listeners', app.monthly_listeners],
    ['Instagram', app.instagram],
    ['Spotify', app.spotify],
    ['YouTube', app.youtube],
    ['Submitted', app.created_at],
    ['Status', app.status],
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/10 via-surface to-surface p-6 shadow-2xl shadow-black/30"
      data-testid={`enterprise-app-${app.id}`}
    >
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex-1">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0070f3]/20">
              <span className="text-lg font-semibold text-[#0070f3]">
                {app.user_name?.charAt(0)?.toUpperCase() || 'E'}
              </span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-2xl font-semibold text-white">{app.user_name}</h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-300">
                  <Crown className="h-3 w-3" />
                  Enterprise
                </span>
              </div>
              <p className="text-sm text-gray-400">{app.user_email}</p>
            </div>
          </div>

          <div className="mb-6 rounded-xl border border-white/10 bg-black/20 p-4">
            <p className="text-sm uppercase tracking-[0.25em] text-amber-200">Request Summary</p>
            <p className="mt-2 text-gray-300">{app.description || 'No description provided.'}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-gray-300">
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                Seats: {app.seat_count ?? seatContacts.length}
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                {isDemoRequest ? 'Demo request' : `Estimate: $${priceEstimate}/month`}
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                Terms: {termsAccepted ? 'Accepted' : 'Not accepted'}
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                Submitted: {formatDate(app.created_at)}
              </span>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="mb-3 text-xs uppercase tracking-[0.25em] text-gray-400">Identity</p>
              <dl className="space-y-2 text-sm">
                {requestRows.slice(0, 4).map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-3">
                    <dt className="text-gray-400">{label}</dt>
                    <dd className="max-w-[65%] text-right text-white">{formatValue(value)}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="mb-3 text-xs uppercase tracking-[0.25em] text-gray-400">Proof</p>
              <dl className="space-y-2 text-sm">
                {requestRows.slice(4, 8).map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-3">
                    <dt className="text-gray-400">{label}</dt>
                    <dd className="max-w-[65%] text-right text-white">{formatValue(value)}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="mb-3 text-xs uppercase tracking-[0.25em] text-gray-400">Reach</p>
              <dl className="space-y-2 text-sm">
                {requestRows.slice(8, 12).map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-3">
                    <dt className="text-gray-400">{label}</dt>
                    <dd className="max-w-[65%] text-right text-white">{formatValue(value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {websiteUrl && (
              <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-[#66a8ff] hover:border-[#66a8ff]/40">
                <Globe className="h-4 w-4" />
                Open website
              </a>
            )}
            {instagramUrl && (
              <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-[#66a8ff] hover:border-[#66a8ff]/40">
                <Instagram className="h-4 w-4" />
                Open Instagram
              </a>
            )}
            {spotifyUrl && (
              <a href={spotifyUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-emerald-400 hover:border-emerald-400/40">
                <Music2 className="h-4 w-4" />
                Open Spotify
              </a>
            )}
            {youtubeUrl && (
              <a href={youtubeUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-red-400 hover:border-red-400/40">
                <Youtube className="h-4 w-4" />
                Open YouTube
              </a>
            )}
          </div>

          <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h4 className="font-semibold text-white">Team Seats</h4>
              <span className="text-xs text-gray-400">{seatContacts.length} seat(s) requested</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {seatContacts.length > 0 ? seatContacts.map((seat, index) => (
                <div key={`${seat.role || 'seat'}-${index}`} className="rounded-lg border border-white/10 bg-surface p-4">
                  <p className="text-sm font-medium text-white">{seat.role || `Seat ${index + 1}`}</p>
                  <p className="mt-2 text-sm text-gray-300">{formatValue(seat.name)}</p>
                  <p className="text-sm text-gray-400">{formatValue(seat.email)}</p>
                </div>
              )) : (
                <p className="text-sm text-gray-400">No seat contacts were submitted.</p>
              )}
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4">
            <p className="mb-3 text-xs uppercase tracking-[0.25em] text-gray-400">Agreement</p>
            <p className="text-sm text-gray-300">
              Enterprise terms accepted: <span className="text-white">{termsAccepted ? 'Yes' : 'No'}</span>
            </p>
          </div>
        </div>

        <div className="w-full xl:w-[360px]">
          <div className="rounded-2xl border border-white/10 bg-black/25 p-5">
            <p className="text-xs uppercase tracking-[0.25em] text-amber-200">Action</p>
            <p className="mt-2 text-sm text-gray-400">
              {isDemoRequest
                ? 'Review the demo request, then move it forward to send a scheduling follow-up to the contact email on file.'
                : 'Review the full enterprise request, then send the checkout email only when this label is approved.'}
            </p>
            <div className="mt-5 flex flex-col gap-3">
              <Button
                onClick={() => onApprove(app.id)}
                disabled={actionLoading === app.id}
                className="bg-emerald-500 hover:bg-emerald-600 text-white"
                data-testid={`approve-partner-${app.id}`}
              >
                {actionLoading === app.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 mr-2" />
                    {isDemoRequest ? 'Move Forward' : 'Send Checkout Email'}
                  </>
                )}
              </Button>
              <Button
                onClick={() => onReject(app.id)}
                disabled={actionLoading === app.id}
                variant="outline"
                className="border-red-500/50 text-red-400 hover:bg-red-500/10"
                data-testid={`reject-partner-${app.id}`}
              >
                <XCircle className="w-4 h-4 mr-2" />
                Reject
              </Button>
            </div>
            <div className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4 text-xs text-gray-300">
              <p className="font-medium text-white">Full request snapshot</p>
              <div className="mt-3 space-y-2">
                {requestRows.map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-3">
                    <span className="text-gray-400">{label}</span>
                    <span className="max-w-[60%] text-right text-white">{formatValue(value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default function AdminPartners() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [planFilter, setPlanFilter] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    loadApplications();
  }, []);

  const loadApplications = async () => {
    try {
      const { data } = await adminAPI.getPartners();
      setApplications(data);
    } catch (err) {
      console.error('Failed to load applications:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (appId) => {
    setActionLoading(appId);
    try {
      await adminAPI.approvePartner(appId);
      loadApplications();
    } catch (err) {
      console.error('Failed to approve:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (appId) => {
    setActionLoading(appId);
    try {
      await adminAPI.rejectPartner(appId);
      loadApplications();
    } catch (err) {
      console.error('Failed to reject:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const visibleApplications = applications.filter((app) => {
    const matchesPlan = planFilter === 'all' || (app.plan_type || 'partner') === planFilter;
    const haystack = [app.user_name, app.user_email, app.company_name, app.description].filter(Boolean).join(' ').toLowerCase();
    const matchesQuery = !query.trim() || haystack.includes(query.trim().toLowerCase());
    return matchesPlan && matchesQuery;
  });

  const pendingApps = visibleApplications.filter(a => a.status === 'pending');
  const processedApps = visibleApplications.filter(a => a.status !== 'pending');
  const pendingEnterpriseApps = pendingApps.filter((app) => (app.plan_type || 'partner') === 'enterprise');
  const pendingStandardApps = pendingApps.filter((app) => (app.plan_type || 'partner') !== 'enterprise');

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-[#0070f3]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-partners-title">
                Plan Applications
              </h1>
              <p className="text-gray-400 text-sm">
                Review Partner, Artist+, and Enterprise inquiries
              </p>
            </div>
          </div>
          <div className="mt-6 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search inquiries..."
                className="pl-10 bg-surface border-white/10 text-white"
              />
            </div>
            <Select value={planFilter} onValueChange={setPlanFilter}>
              <SelectTrigger className="w-full md:w-52 bg-surface border-white/10 text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-surface border-white/10">
                <SelectItem value="all" className="text-white">All plans</SelectItem>
                <SelectItem value="partner" className="text-white">Partner</SelectItem>
                <SelectItem value="manager" className="text-white">Artist+</SelectItem>
                <SelectItem value="enterprise" className="text-white">Enterprise</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : pendingApps.length === 0 && processedApps.length === 0 ? (
          <div className="text-center py-20">
            <Building2 className="w-16 h-16 text-gray-600 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">No applications</h3>
            <p className="text-gray-400">
              New plan inquiries will appear here
            </p>
          </div>
        ) : (
          <>
            {pendingEnterpriseApps.length > 0 && (
              <div className="mb-10">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="font-semibold text-white">
                    Enterprise Review ({pendingEnterpriseApps.length})
                  </h2>
                  <p className="text-sm text-gray-400">
                    Full white-label requests, seat counts, and application details
                  </p>
                </div>
                <div className="space-y-6">
                  {pendingEnterpriseApps.map((app) => (
                    <EnterpriseRequestPanel
                      key={app.id}
                      app={app}
                      actionLoading={actionLoading}
                      onApprove={handleApprove}
                      onReject={handleReject}
                    />
                  ))}
                </div>
              </div>
            )}

            {pendingStandardApps.length > 0 && (
              <div className="mb-8">
                <h2 className="font-semibold text-white mb-4">
                  Pending ({pendingStandardApps.length})
                </h2>
                <div className="space-y-4">
                  {pendingStandardApps.map((app, i) => {
                    const instagramUrl = normalizeExternalUrl('instagram', app.instagram);
                    const spotifyUrl = normalizeExternalUrl('spotify', app.spotify);
                    const youtubeUrl = normalizeExternalUrl('youtube', app.youtube);
                    const websiteUrl = normalizeExternalUrl('website', app.website);
                    const planMeta = planConfig[app.plan_type || 'partner'] || planConfig.partner;
                    const Icon = planMeta.icon;

                    return (
                      <motion.div
                        key={app.id || i}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.05 }}
                        className="p-6 rounded-lg bg-surface border border-white/10"
                        data-testid={`partner-app-${app.id}`}
                      >
                        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-3">
                              <div className="w-10 h-10 rounded-full bg-[#0070f3]/20 flex items-center justify-center">
                                <span className="text-[#0070f3] font-semibold">
                                  {app.user_name?.charAt(0)?.toUpperCase() || 'U'}
                                </span>
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="font-semibold text-white">{app.user_name}</h3>
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${planMeta.bg} ${planMeta.color}`}>
                                    <Icon className="w-3 h-3" />
                                    {planMeta.label}
                                  </span>
                                </div>
                                <p className="text-sm text-gray-400">{app.user_email}</p>
                              </div>
                            </div>

                            <p className="text-gray-300 mb-4">{app.description}</p>

                            <div className="flex flex-wrap gap-4 text-sm mb-3">
                              {instagramUrl && (
                                <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[#0070f3] hover:underline">
                                  <Instagram className="w-4 h-4" />
                                  Instagram
                                </a>
                              )}
                              {spotifyUrl && (
                                <a href={spotifyUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-emerald-400 hover:underline">
                                  <Music2 className="w-4 h-4" />
                                  Spotify
                                </a>
                              )}
                              {youtubeUrl && (
                                <a href={youtubeUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-red-400 hover:underline">
                                  <Youtube className="w-4 h-4" />
                                  YouTube
                                </a>
                              )}
                              {websiteUrl && (
                                <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-cyan-400 hover:underline">
                                  <Globe className="w-4 h-4" />
                                  Website
                                </a>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-3 text-xs text-gray-400">
                              {app.company_name && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Company: {app.company_name}</span>}
                              {app.monthly_listeners ? <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Listeners: {app.monthly_listeners.toLocaleString()}</span> : null}
                              {app.team_size ? <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Team: {app.team_size}</span> : null}
                              {app.roster_size ? <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Roster: {app.roster_size}</span> : null}
                              {app.seat_count ? <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Seats: {app.seat_count}</span> : null}
                            </div>
                          </div>

                          <div className="flex gap-3">
                            <Button
                              onClick={() => handleApprove(app.id)}
                              disabled={actionLoading === app.id}
                              className="bg-emerald-500 hover:bg-emerald-600 text-white"
                              data-testid={`approve-partner-${app.id}`}
                            >
                              {actionLoading === app.id ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <>
                                  <CheckCircle2 className="w-4 h-4 mr-2" />
                                  {app.plan_type === 'enterprise' ? 'Send Checkout Email' : 'Approve'}
                                </>
                              )}
                            </Button>
                            <Button
                              onClick={() => handleReject(app.id)}
                              disabled={actionLoading === app.id}
                              variant="outline"
                              className="border-red-500/50 text-red-400 hover:bg-red-500/10"
                              data-testid={`reject-partner-${app.id}`}
                            >
                              <XCircle className="w-4 h-4 mr-2" />
                              Reject
                            </Button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            )}

            {processedApps.length > 0 && (
              <div>
                <h2 className="font-semibold text-white mb-4">
                  Processed ({processedApps.length})
                </h2>
                <div className="space-y-4">
                  {processedApps.map((app, i) => {
                    const planMeta = planConfig[app.plan_type || 'partner'] || planConfig.partner;
                    return (
                      <div
                        key={app.id || i}
                        className="p-4 rounded-lg bg-surface border border-white/10 opacity-60"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-white">{app.user_name}</p>
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${planMeta.bg} ${planMeta.color}`}>
                                {planMeta.label}
                              </span>
                            </div>
                            <p className="text-xs text-gray-400">{app.user_email}</p>
                          </div>
                          <span className={`px-3 py-1 rounded-full text-xs ${
                            ['approved', 'approved_pending_payment', 'paid'].includes(app.status)
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-red-500/20 text-red-400'
                          }`}>
                            {app.status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}

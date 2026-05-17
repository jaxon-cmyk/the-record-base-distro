import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../components/Layout';
import { audienceAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Textarea } from '../components/ui/textarea';
import { Download, Loader2, Mail, Users, Music2, Radio, Save } from 'lucide-react';

const fanStatuses = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'superfan', label: 'Superfan' },
  { value: 'inactive', label: 'Inactive' },
];

function downloadCsv(rows) {
  const header = ['Email', 'Release', 'Artists', 'Signed Up', 'Spotify Connected', 'Release Live Notified'];
  const csvRows = [
    header.join(','),
    ...rows.map((row) => ([
      row.email,
      row.release_title,
      (row.primary_artists || []).join(' / '),
      row.created_at ? new Date(row.created_at).toLocaleString() : '',
      row.spotify_connected ? 'Yes' : 'No',
      row.notified_live ? 'Yes' : 'No',
    ].map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))),
  ];
  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'pre-save-fans.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function Fans() {
  const [data, setData] = useState(null);
  const [releaseId, setReleaseId] = useState('all');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState({});
  const [savingId, setSavingId] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const loadingTimer = window.setTimeout(() => setLoading(false), 2500);
      try {
        const { data: response } = await audienceAPI.getPreSaves(releaseId === 'all' ? undefined : releaseId);
        setData(response);
      } catch (err) {
        console.error('Failed to load fan data:', err);
      } finally {
        window.clearTimeout(loadingTimer);
        setLoading(false);
      }
    };

    load();
  }, [releaseId]);

  const signups = useMemo(() => data?.signups || [], [data?.signups]);
  const releases = useMemo(() => data?.releases || [], [data?.releases]);
  const latestSignup = useMemo(() => signups[0], [signups]);

  const updateDraft = (signupId, field, value) => {
    setEditing((current) => ({
      ...current,
      [signupId]: {
        ...(current[signupId] || {}),
        [field]: value,
      },
    }));
  };

  const saveSignup = async (signup) => {
    const draft = editing[signup.id] || {};
    setSavingId(signup.id);
    try {
      const payload = {
        status: draft.status ?? signup.status,
        notes: draft.notes ?? signup.notes ?? '',
        tags: (draft.tags ?? (signup.tags || []).join(','))
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
      };
      const { data: updated } = await audienceAPI.updatePreSave(signup.id, payload);
      setData((current) => ({
        ...current,
        summary: {
          ...(current?.summary || {}),
          status_breakdown: (current?.signups || []).reduce((acc, item) => {
            const status = item.id === signup.id ? updated.status : item.status;
            acc[status] = (acc[status] || 0) + 1;
            return acc;
          }, {}),
        },
        signups: (current?.signups || []).map((item) => (item.id === signup.id ? { ...item, ...updated } : item)),
      }));
    } catch (err) {
      console.error('Failed to update signup:', err);
    } finally {
      setSavingId('');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Fans & Pre-Saves</h1>
            <p className="text-gray-400 mt-1">See who joined your pre-save campaigns and which releases are capturing the most demand.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <Select value={releaseId} onValueChange={setReleaseId}>
              <SelectTrigger className="w-full sm:w-72 bg-surface border-white/10 text-white">
                <SelectValue placeholder="Filter by release" />
              </SelectTrigger>
              <SelectContent className="bg-surface border-white/10">
                <SelectItem value="all" className="text-white">All Releases</SelectItem>
                {releases.map((release) => (
                  <SelectItem key={release.id} value={release.id} className="text-white">
                    {release.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={() => downloadCsv(signups)} variant="outline" className="border-white/10 text-white hover:bg-white/5" disabled={signups.length === 0}>
              <Download className="w-4 h-4 mr-2" />
              Export CSV
            </Button>
          </div>
        </div>

        {loading && !data ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-[#0070f3]" />
          </div>
        ) : (
          <>
            <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
              {[
                { label: 'Total Signups', value: data?.summary?.total_signups || 0, icon: Users, tone: 'bg-[#0070f3]/15 text-[#66a8ff]' },
                { label: 'Spotify Connected', value: data?.summary?.spotify_connected || 0, icon: Radio, tone: 'bg-emerald-500/15 text-emerald-300' },
                { label: 'Release-Day Emails Sent', value: data?.summary?.notified_live || 0, icon: Mail, tone: 'bg-amber-500/15 text-amber-200' },
                { label: 'Tracked Releases', value: data?.summary?.release_count || 0, icon: Music2, tone: 'bg-white/10 text-white' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="rounded-xl border border-white/10 bg-surface p-5">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-4 ${item.tone}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <p className="text-sm text-gray-500 mb-1">{item.label}</p>
                    <p className="font-unbounded text-2xl text-white">{item.value}</p>
                  </div>
                );
              })}
            </div>

            <div className="grid xl:grid-cols-[0.68fr_1.32fr] gap-6">
              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <h2 className="font-unbounded text-lg text-white mb-4">Campaign Snapshot</h2>
                {latestSignup ? (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Most Recent Fan</p>
                      <p className="text-white font-medium">{latestSignup.email}</p>
                      <p className="text-sm text-gray-400 mt-2">{latestSignup.release_title}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-4 text-sm text-gray-300">
                      Fans captured here are your clearest early-release audience. Use this list for release-day follow-up, partner outreach, and campaign momentum tracking.
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3">CRM Segments</p>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        {fanStatuses.map((item) => (
                          <div key={item.value} className="rounded-lg border border-white/10 bg-surface px-3 py-3">
                            <p className="text-gray-500 mb-1">{item.label}</p>
                            <p className="text-white font-medium">{data?.summary?.status_breakdown?.[item.value] || 0}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
                    <p className="text-white font-medium mb-2">No fan captures yet</p>
                    <p className="text-sm text-gray-400">Once a release starts collecting pre-saves, the audience list will show up here.</p>
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <h2 className="font-unbounded text-lg text-white mb-4">Fan List</h2>
                {signups.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
                    <p className="text-white font-medium mb-2">No pre-save audience yet</p>
                    <p className="text-sm text-gray-400">Try sharing your smart link and pre-save page more aggressively, then come back here to review the fan list.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {signups.map((signup) => (
                      <div key={signup.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                        <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
                          <div>
                            <p className="text-white font-medium">{signup.email}</p>
                            <p className="text-sm text-gray-400">{signup.release_title}</p>
                            <p className="text-xs text-gray-500 mt-1">{(signup.primary_artists || []).join(', ')}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <span className={`px-3 py-1 rounded-full text-xs border ${signup.spotify_connected ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-white/10 bg-white/5 text-gray-300'}`}>
                              {signup.spotify_connected ? 'Spotify Connected' : 'Email Only'}
                            </span>
                            <span className={`px-3 py-1 rounded-full text-xs border ${signup.notified_live ? 'border-[#0070f3]/30 bg-[#0070f3]/10 text-[#66a8ff]' : 'border-white/10 bg-white/5 text-gray-300'}`}>
                              {signup.notified_live ? 'Release Day Sent' : 'Awaiting Release Day'}
                            </span>
                          </div>
                        </div>
                        <div className="grid xl:grid-cols-[180px_1fr_160px] gap-3 mt-4">
                          <Select value={editing[signup.id]?.status ?? signup.status ?? 'new'} onValueChange={(value) => updateDraft(signup.id, 'status', value)}>
                            <SelectTrigger className="bg-surface border-white/10 text-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-surface border-white/10">
                              {fanStatuses.map((item) => (
                                <SelectItem key={item.value} value={item.value} className="text-white">{item.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <div className="space-y-2">
                            <Input
                              value={editing[signup.id]?.tags ?? (signup.tags || []).join(', ')}
                              onChange={(event) => updateDraft(signup.id, 'tags', event.target.value)}
                              placeholder="Tags: priority-vip, email-first, playlist"
                              className="bg-surface border-white/10 text-white"
                            />
                            <Textarea
                              value={editing[signup.id]?.notes ?? signup.notes ?? ''}
                              onChange={(event) => updateDraft(signup.id, 'notes', event.target.value)}
                              placeholder="Notes about this fan or campaign follow-up"
                              className="bg-surface border-white/10 text-white min-h-[84px]"
                            />
                          </div>
                          <Button onClick={() => saveSignup(signup)} disabled={savingId === signup.id} className="bg-[#0070f3] hover:bg-[#328bf6] text-white self-start">
                            {savingId === signup.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                            Save CRM
                          </Button>
                        </div>
                        <p className="text-xs text-gray-500 mt-3">{signup.created_at ? new Date(signup.created_at).toLocaleString() : ''}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../components/Layout';
import { audienceAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Download, Loader2, Mail, Users, Music2, Radio } from 'lucide-react';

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

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const { data: response } = await audienceAPI.getPreSaves(releaseId === 'all' ? undefined : releaseId);
        setData(response);
      } catch (err) {
        console.error('Failed to load fan data:', err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [releaseId]);

  const signups = data?.signups || [];
  const releases = data?.releases || [];
  const latestSignup = useMemo(() => signups[0], [signups]);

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

        {loading ? (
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
                        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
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

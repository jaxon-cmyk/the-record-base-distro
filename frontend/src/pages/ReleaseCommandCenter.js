import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { releasesAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import {
  ArrowRight, CheckCircle2, Copy, Download, Loader2, Mail, Radio, Sparkles, Users, Workflow,
} from 'lucide-react';

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function ReleaseCommandCenter() {
  const { releaseId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const { data: response } = await releasesAPI.getCommandCenter(releaseId);
        setData(response);
      } catch (err) {
        console.error('Failed to load command center:', err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [releaseId]);

  const release = data?.release;
  const readiness = data?.readiness;
  const fanSummary = data?.fan_summary;
  const splitPreview = data?.split_preview;
  const campaignKit = data?.campaign_kit;
  const activity = data?.activity || [];

  const readinessTone = useMemo(() => {
    const score = readiness?.score || 0;
    if (score >= 85) return 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10';
    if (score >= 65) return 'text-amber-200 border-amber-500/30 bg-amber-500/10';
    return 'text-red-300 border-red-500/30 bg-red-500/10';
  }, [readiness?.score]);

  const copyValue = async (value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      window.setTimeout(() => setCopied(''), 1800);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const exportCampaignKit = async () => {
    try {
      const { data: response } = await releasesAPI.getCampaignKit(releaseId);
      downloadJson(`${release?.title || 'release'}-campaign-kit.json`, response);
    } catch (err) {
      console.error('Failed to export campaign kit:', err);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : !release ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-red-300">
            This release command center could not be loaded.
          </div>
        ) : (
          <>
            <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-5 mb-8">
              <div>
                <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Release Command Center</p>
                <h1 className="font-unbounded text-2xl sm:text-4xl text-white">{release.title}</h1>
                <p className="text-gray-400 mt-2">{release.primary_artists?.join(', ')} • {release.status?.replace(/_/g, ' ')}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/music">
                  <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">Back To Music</Button>
                </Link>
                <Button onClick={exportCampaignKit} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  <Download className="w-4 h-4 mr-2" />
                  Export Campaign Kit
                </Button>
              </div>
            </div>

            <div className="grid lg:grid-cols-[0.92fr_1.08fr] gap-6 mb-6">
              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center justify-between gap-4 mb-5">
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Release Readiness</h2>
                    <p className="text-sm text-gray-400">A fast view of what is ready and what still needs attention.</p>
                  </div>
                  <div className={`rounded-full border px-4 py-2 text-sm font-semibold ${readinessTone}`}>
                    {readiness?.score || 0}% Ready
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {(readiness?.checks || []).map((check) => (
                    <div key={check.key} className={`rounded-lg border px-4 py-3 text-sm ${check.pass ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-200' : 'border-white/10 bg-surface-elevated text-gray-300'}`}>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className={`w-4 h-4 ${check.pass ? 'text-emerald-300' : 'text-gray-500'}`} />
                        {check.label}
                      </div>
                    </div>
                  ))}
                </div>
                {!!readiness?.blockers?.length && (
                  <div className="mt-5 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
                    <p className="text-sm font-medium text-amber-200 mb-2">Priority blockers</p>
                    <div className="space-y-2 text-sm text-amber-100">
                      {readiness.blockers.slice(0, 4).map((item) => <p key={item}>{item}</p>)}
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                    <Workflow className="w-5 h-5 text-[#66a8ff]" />
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Launch Snapshot</h2>
                    <p className="text-sm text-gray-400">Share links, fan capture, and campaign assets in one place.</p>
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-3 mb-5">
                  {[
                    { label: 'Fan Signups', value: fanSummary?.total_signups || 0, icon: Users },
                    { label: 'Spotify Connected', value: fanSummary?.spotify_connected || 0, icon: Radio },
                    { label: 'Release-Day Sent', value: fanSummary?.notified_live || 0, icon: Mail },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.label} className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                        <Icon className="w-4 h-4 text-[#66a8ff] mb-3" />
                        <p className="text-xs text-gray-500 mb-1">{item.label}</p>
                        <p className="font-unbounded text-2xl text-white">{item.value}</p>
                      </div>
                    );
                  })}
                </div>
                <div className="space-y-3">
                  {[
                    ['Smart Link', release.smart_link_url],
                    ['Pre-Save', release.pre_save_url],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-gray-500 mb-1">{label}</p>
                        <p className="text-sm text-white truncate">{value}</p>
                      </div>
                      <Button type="button" variant="ghost" className="text-white hover:bg-white/5" onClick={() => copyValue(value)}>
                        <Copy className="w-4 h-4 mr-2" />
                        {copied === value ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="grid lg:grid-cols-[1.02fr_0.98fr] gap-6 mb-6">
              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center">
                    <Sparkles className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Campaign Kit</h2>
                    <p className="text-sm text-gray-400">Promo copy you can hand to the team today.</p>
                  </div>
                </div>
                <div className="space-y-4">
                  {[
                    ['Headline', campaignKit?.headline],
                    ['Fan Message', campaignKit?.fan_message],
                    ['Instagram Caption', campaignKit?.instagram_caption],
                    ['TikTok Hook', campaignKit?.tiktok_hook],
                    ['Fan Email Subject', campaignKit?.fan_email_subject],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">{label}</p>
                      <p className="text-sm text-gray-200">{value}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/15 flex items-center justify-center">
                    <ArrowRight className="w-5 h-5 text-emerald-300" />
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Split Preview</h2>
                    <p className="text-sm text-gray-400">A quick check before revenue starts flowing.</p>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 px-4 py-4 flex items-center justify-between">
                    <p className="text-white font-medium">{splitPreview?.owner?.label || 'Owner'}</p>
                    <p className="font-unbounded text-[#66a8ff]">{splitPreview?.owner?.share_percent ?? 0}%</p>
                  </div>
                  {(splitPreview?.collaborators || []).length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-4 text-sm text-gray-400">
                      No collaborator splits have been added yet.
                    </div>
                  ) : (
                    (splitPreview?.collaborators || []).map((split) => (
                      <div key={split.email} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3 flex items-center justify-between gap-4">
                        <p className="text-sm text-white">{split.email}</p>
                        <p className="text-sm text-gray-300">{split.share_percent}%</p>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            <section className="rounded-2xl border border-white/10 bg-surface p-6">
              <h2 className="font-unbounded text-lg text-white mb-5">Team Activity Timeline</h2>
              {activity.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                  Timeline events will appear here as the team edits, submits, and launches this release.
                </div>
              ) : (
                <div className="space-y-3">
                  {activity.map((item) => (
                    <div key={item.id} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-4">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <p className="text-white">{item.message}</p>
                        <p className="text-xs text-gray-500">{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</p>
                      </div>
                      <p className="text-sm text-gray-400 mt-1">{item.actor_name || 'System'}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}

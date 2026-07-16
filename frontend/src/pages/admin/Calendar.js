import { useEffect, useState } from 'react';
import { CalendarDays, Check, Copy, ExternalLink, Loader2, PlugZap, Unplug } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { adminAPI } from '../../lib/api';

const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function AdminCalendar() {
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await adminAPI.getCalendar();
      setData(response.data);
      setSettings(response.data.settings);
    } catch (err) {
      setError(err.response?.data?.detail || 'Calendar settings could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const params = new URLSearchParams(window.location.search);
    if (params.get('calendar') === 'connected') setMessage('Google Calendar connected successfully.');
    if (params.get('calendar') === 'error') setError(params.get('message') || 'Google Calendar could not be connected.');
  }, []);

  const connect = async () => {
    setError('');
    try {
      const { data: response } = await adminAPI.startCalendarOAuth();
      window.location.assign(response.authorization_url);
    } catch (err) {
      setError(err.response?.data?.detail || 'Google connection could not be started.');
    }
  };

  const disconnect = async () => {
    if (!window.confirm('Disconnect Google Calendar? New bookings will stop until it is reconnected.')) return;
    await adminAPI.disconnectCalendar();
    setMessage('Google Calendar disconnected.');
    await load();
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { data: response } = await adminAPI.updateCalendarSettings(settings);
      setSettings(response.settings);
      setMessage('Booking settings saved.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const setNumber = (key, value) => setSettings({ ...settings, [key]: Number(value) });
  const toggleDay = (day) => setSettings({
    ...settings,
    weekdays: settings.weekdays.includes(day) ? settings.weekdays.filter((value) => value !== day) : [...settings.weekdays, day].sort(),
  });

  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#66a8ff]">Scheduling</p>
            <h1 className="mt-2 font-unbounded text-3xl text-white">Booking Calendar</h1>
            <p className="mt-2 text-sm text-gray-400">Connect Google once, then automatically create events and invite each guest.</p>
          </div>
          {data?.public_url && <Button asChild variant="outline" className="border-white/10 bg-white/5 text-white"><a href={data.public_url} target="_blank" rel="noreferrer">Open booking page <ExternalLink className="ml-2 h-4 w-4" /></a></Button>}
        </div>

        {(message || error) && <div className={`mt-6 rounded-xl border p-4 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>{error || message}</div>}

        {loading ? <div className="flex min-h-[420px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-[#0070f3]" /></div> : !settings ? (
          <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 text-center">
            <p className="max-w-lg text-sm text-gray-400">{error || 'Calendar settings could not be loaded.'}</p>
            <Button type="button" onClick={load} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Retry</Button>
          </div>
        ) : (
          <div className="mt-7 grid gap-6 lg:grid-cols-[0.78fr_1.22fr]">
            <div className="space-y-6">
              <section className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3"><div className="rounded-xl bg-[#0070f3]/15 p-3"><CalendarDays className="h-5 w-5 text-[#66a8ff]" /></div><div><h2 className="font-unbounded text-lg text-white">Google Calendar</h2><p className="text-xs text-gray-500">Primary calendar</p></div></div>
                  <span className={`rounded-full px-3 py-1 text-xs ${data.connected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5 text-gray-400'}`}>{data.connected ? 'Connected' : 'Not connected'}</span>
                </div>
                {data.connected ? (
                  <div className="mt-6">
                    <p className="text-sm text-gray-300">{data.connected_email || 'Google account connected'}</p>
                    <Button onClick={disconnect} variant="outline" className="mt-4 border-red-500/20 bg-red-500/5 text-red-200 hover:bg-red-500/10"><Unplug className="mr-2 h-4 w-4" /> Disconnect</Button>
                  </div>
                ) : (
                  <div className="mt-6">
                    <p className="text-sm leading-6 text-gray-400">Google will ask for permission to check busy times and create events with guest invitations.</p>
                    <Button onClick={connect} disabled={!data.oauth_configured} className="mt-4 bg-[#0070f3] hover:bg-[#328bf6]"><PlugZap className="mr-2 h-4 w-4" /> Connect Google Calendar</Button>
                    {!data.oauth_configured && <p className="mt-3 text-xs text-amber-300">Add the Google OAuth environment values shown below before connecting.</p>}
                  </div>
                )}
              </section>

              <section className="rounded-3xl border border-white/10 bg-surface p-6">
                <h2 className="font-unbounded text-lg text-white">Shareable link</h2>
                <div className="mt-4 flex gap-2"><Input readOnly value={data.public_url} className="border-white/10 bg-white/5" /><Button variant="outline" onClick={() => navigator.clipboard.writeText(data.public_url)} className="border-white/10 bg-white/5"><Copy className="h-4 w-4" /></Button></div>
              </section>

              {!data.oauth_configured && <section className="rounded-3xl border border-amber-500/20 bg-amber-500/5 p-6 text-sm text-gray-300"><p className="font-semibold text-amber-200">Server setup required</p><p className="mt-3 font-mono text-xs">GOOGLE_CALENDAR_CLIENT_ID</p><p className="mt-1 font-mono text-xs">GOOGLE_CALENDAR_CLIENT_SECRET</p><p className="mt-1 font-mono text-xs">GOOGLE_CALENDAR_TOKEN_ENCRYPTION_SECRET</p><p className="mt-4 text-xs text-gray-500">Authorized redirect URI: {data.redirect_uri}</p></section>}
            </div>

            <section className="rounded-3xl border border-white/10 bg-surface p-6 sm:p-8">
              <div className="flex items-center justify-between"><div><h2 className="font-unbounded text-xl text-white">Availability</h2><p className="mt-1 text-sm text-gray-500">Controls what visitors can book.</p></div><label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={settings.enabled} onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })} /> Booking live</label></div>
              <div className="mt-7 space-y-5">
                <div><Label>Meeting title</Label><Input value={settings.title} onChange={(e) => setSettings({ ...settings, title: e.target.value })} className="mt-1 border-white/10 bg-white/5" /></div>
                <div><Label>Description</Label><Textarea value={settings.description} onChange={(e) => setSettings({ ...settings, description: e.target.value })} className="mt-1 border-white/10 bg-white/5" /></div>
                <div><Label>Available days</Label><div className="mt-2 flex flex-wrap gap-2">{weekdayLabels.map((label, day) => <button key={label} type="button" onClick={() => toggleDay(day)} className={`rounded-lg border px-3 py-2 text-xs ${settings.weekdays.includes(day) ? 'border-[#0070f3] bg-[#0070f3]/20 text-white' : 'border-white/10 bg-white/5 text-gray-500'}`}>{settings.weekdays.includes(day) && <Check className="mr-1 inline h-3 w-3" />}{label}</button>)}</div></div>
                <div className="grid gap-4 sm:grid-cols-2"><div><Label>Start time</Label><Input type="time" value={settings.start_time} onChange={(e) => setSettings({ ...settings, start_time: e.target.value })} className="mt-1 border-white/10 bg-white/5" /></div><div><Label>End time</Label><Input type="time" value={settings.end_time} onChange={(e) => setSettings({ ...settings, end_time: e.target.value })} className="mt-1 border-white/10 bg-white/5" /></div></div>
                <div className="grid gap-4 sm:grid-cols-2"><div><Label>Timezone</Label><Input value={settings.timezone} onChange={(e) => setSettings({ ...settings, timezone: e.target.value })} className="mt-1 border-white/10 bg-white/5" /></div><div><Label>Meeting length (minutes)</Label><Input type="number" min="15" max="180" value={settings.duration_minutes} onChange={(e) => setNumber('duration_minutes', e.target.value)} className="mt-1 border-white/10 bg-white/5" /></div></div>
                <div className="grid gap-4 sm:grid-cols-3"><div><Label>Slot spacing</Label><Input type="number" min="15" value={settings.slot_interval_minutes} onChange={(e) => setNumber('slot_interval_minutes', e.target.value)} className="mt-1 border-white/10 bg-white/5" /></div><div><Label>Buffer</Label><Input type="number" min="0" value={settings.buffer_minutes} onChange={(e) => setNumber('buffer_minutes', e.target.value)} className="mt-1 border-white/10 bg-white/5" /></div><div><Label>Notice (hours)</Label><Input type="number" min="0" value={settings.minimum_notice_hours} onChange={(e) => setNumber('minimum_notice_hours', e.target.value)} className="mt-1 border-white/10 bg-white/5" /></div></div>
                <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 sm:flex-row sm:items-center sm:justify-between"><label className="flex items-center gap-3 text-sm text-gray-300"><input type="checkbox" checked={settings.create_google_meet} onChange={(e) => setSettings({ ...settings, create_google_meet: e.target.checked })} /> Add a unique Google Meet link</label><Button onClick={save} disabled={saving} className="bg-[#0070f3] hover:bg-[#328bf6]">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save settings</Button></div>
              </div>
            </section>
          </div>
        )}
      </div>
    </Layout>
  );
}

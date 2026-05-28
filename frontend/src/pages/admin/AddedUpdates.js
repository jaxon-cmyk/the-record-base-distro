import { useEffect, useState } from 'react';
import { RefreshCw, Rocket, Send, XCircle } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Badge } from '../../components/ui/badge';
import { adminAPI } from '../../lib/api';
import { toast } from '../../components/ui/sonner';

const defaultNotice = {
  enabled: false,
  id: '',
  message: 'The website has been updated.',
  button_label: 'Reload',
  updated_at: null,
  updated_by: null,
};

export default function AdminAddedUpdates() {
  const [notice, setNotice] = useState(defaultNotice);
  const [message, setMessage] = useState(defaultNotice.message);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadNotice = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getSiteUpdateNotice();
      const nextNotice = { ...defaultNotice, ...(data || {}) };
      setNotice(nextNotice);
      setMessage(nextNotice.message || defaultNotice.message);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not load update notice.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotice();
  }, []);

  const publishUpdate = async () => {
    setSaving(true);
    try {
      const { data } = await adminAPI.updateSiteUpdateNotice({
        enabled: true,
        message: message.trim() || defaultNotice.message,
        button_label: 'Reload',
      });
      const nextNotice = { ...defaultNotice, ...(data || {}) };
      setNotice(nextNotice);
      setMessage(nextNotice.message || defaultNotice.message);
      toast.success('Update notice published.');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not publish update notice.');
    } finally {
      setSaving(false);
    }
  };

  const clearUpdate = async () => {
    setSaving(true);
    try {
      const { data } = await adminAPI.updateSiteUpdateNotice({ enabled: false });
      const nextNotice = { ...defaultNotice, ...(data || {}) };
      setNotice(nextNotice);
      setMessage(nextNotice.message || defaultNotice.message);
      toast.success('Update notice cleared.');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not clear update notice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),transparent_32%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-6 sm:p-8">
          <Badge className="border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#9fc8ff]">Added Updates</Badge>
          <h1 className="mt-4 font-unbounded text-3xl font-bold text-white">Added Updates</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-white/70">
            Publish a site update notice when users need to reload the web app. Active tabs check for this notice automatically and show a reload button.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <Card className="border-white/10 bg-white/[0.03]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-white">
                <Rocket className="h-5 w-5 text-[#66a8ff]" />
                Publish Reload Notice
              </CardTitle>
              <CardDescription className="text-white/60">
                Clicking publish creates a new update ID, so every browser that has not seen it yet gets the reload prompt.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="update-message" className="text-white/80">User message</Label>
                <Textarea
                  id="update-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  className="min-h-28 border-white/10 bg-black/30 text-white"
                  disabled={loading || saving}
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <Button onClick={publishUpdate} disabled={loading || saving} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  Show Reload Notice
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearUpdate}
                  disabled={loading || saving || !notice.enabled}
                  className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]"
                >
                  <XCircle className="mr-2 h-4 w-4" />
                  Clear Notice
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-white/10 bg-white/[0.03]">
            <CardHeader>
              <CardTitle className="text-white">Current State</CardTitle>
              <CardDescription className="text-white/60">
                This is what the public status endpoint is currently telling browsers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-white/40">Status</p>
                <p className={`mt-2 font-semibold ${notice.enabled ? 'text-emerald-300' : 'text-white/70'}`}>
                  {notice.enabled ? 'Active' : 'Inactive'}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-white/40">Update ID</p>
                <p className="mt-2 break-all font-mono text-white/80">{notice.id || 'None'}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-white/40">Last Updated</p>
                <p className="mt-2 text-white/80">{notice.updated_at ? new Date(notice.updated_at).toLocaleString() : 'Not published yet'}</p>
                {notice.updated_by && <p className="mt-1 text-white/45">{notice.updated_by}</p>}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}

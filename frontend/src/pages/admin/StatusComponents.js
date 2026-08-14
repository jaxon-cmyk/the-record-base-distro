import { useEffect, useState } from 'react';
import { Activity, Plus, RefreshCw, Save } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { adminAPI } from '../../lib/api';
import { toast } from '../../components/ui/sonner';

const STATUS_OPTIONS = [
  { value: 'operational', label: 'Operational' },
  { value: 'degraded', label: 'Degraded' },
  { value: 'outage', label: 'Outage' },
  { value: 'not_configured', label: 'Not configured' },
  { value: 'not_monitored', label: 'Not monitored' },
];

const blankComponent = () => ({
  key: `service-${Date.now()}`,
  label: 'New service',
  status: 'not_monitored',
  description: '',
  manual_override: true,
});

export default function AdminStatusComponents() {
  const [components, setComponents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadComponents = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getStatusComponents();
      setComponents(Array.isArray(data?.components) ? data.components : []);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not load status services.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComponents();
  }, []);

  const updateComponent = (index, field, value) => {
    setComponents((current) => current.map((component, componentIndex) => (
      componentIndex === index ? { ...component, [field]: value } : component
    )));
  };

  const addComponent = () => setComponents((current) => [...current, blankComponent()]);

  const saveComponents = async () => {
    setSaving(true);
    try {
      const payload = components.map(({ key, label, status, description }) => ({
        key: String(key || '').trim(),
        label: String(label || '').trim(),
        status,
        description: String(description || '').trim(),
      }));
      const { data } = await adminAPI.updateStatusComponents({ components: payload });
      setComponents(Array.isArray(data?.components) ? data.components : components);
      toast.success('Status page services saved.');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not save status services.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(16,185,129,0.18),transparent_32%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-6 sm:p-8">
          <Badge className="border-emerald-400/30 bg-emerald-500/10 text-emerald-200">Public Status</Badge>
          <h1 className="mt-4 font-unbounded text-3xl font-bold text-white">Status Page Services</h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-white/70">
            Manage the service cards shown on the public status page. These settings control the public label, description, and displayed status; live probes continue to provide latency and check timestamps.
          </p>
        </div>

        <Card className="border-white/10 bg-white/[0.03]">
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-white">
                <Activity className="h-5 w-5 text-emerald-300" />
                Service surfaces
              </CardTitle>
              <CardDescription className="mt-2 text-white/60">
                Apple Digital Masters is included by default and cannot be accidentally removed from the public page.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={loadComponents} disabled={loading || saving} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Reload
              </Button>
              <Button type="button" onClick={saveComponents} disabled={loading || saving} className="bg-emerald-600 text-white hover:bg-emerald-500">
                {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save changes
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {components.map((component, index) => (
              <div key={`${component.key}-${index}`} className="rounded-2xl border border-white/10 bg-black/20 p-4 sm:p-5">
                <div className="grid gap-4 lg:grid-cols-[1fr_220px]">
                  <div className="space-y-2">
                    <Label htmlFor={`status-label-${index}`} className="text-white/75">Public name</Label>
                    <Input id={`status-label-${index}`} value={component.label || ''} onChange={(event) => updateComponent(index, 'label', event.target.value)} disabled={loading || saving} className="border-white/10 bg-black/30 text-white" />
                    <p className="font-mono text-xs text-white/35">{component.key}</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`status-value-${index}`} className="text-white/75">Displayed status</Label>
                    <select id={`status-value-${index}`} value={component.status || 'not_monitored'} onChange={(event) => updateComponent(index, 'status', event.target.value)} disabled={loading || saving} className="flex h-9 w-full rounded-md border border-white/10 bg-black/30 px-3 py-1 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-400">
                      {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <Label htmlFor={`status-description-${index}`} className="text-white/75">Public description</Label>
                  <Textarea id={`status-description-${index}`} value={component.description || ''} onChange={(event) => updateComponent(index, 'description', event.target.value)} disabled={loading || saving} className="min-h-20 border-white/10 bg-black/30 text-white" maxLength={500} />
                </div>
              </div>
            ))}
            <Button type="button" variant="outline" onClick={addComponent} disabled={loading || saving} className="border-dashed border-white/20 bg-transparent text-white/80 hover:bg-white/[0.05]">
              <Plus className="mr-2 h-4 w-4" />
              Add service surface
            </Button>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}

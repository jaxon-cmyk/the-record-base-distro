import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileWarning, Loader2, Send } from 'lucide-react';
import { Layout } from '../components/Layout';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Checkbox } from '../components/ui/checkbox';
import { socialAPI } from '../lib/api';

const emptyForm = {
  claimant_name: '',
  claimant_email: '',
  rights_owner: '',
  work_description: '',
  target_url: '',
  target_type: 'post',
  target_id: '',
  details: '',
  statement_good_faith: false,
  statement_accuracy: false,
  signature: '',
};

export default function DmcaNotice() {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    setSaving(true);
    try {
      await socialAPI.createDmcaNotice({
        ...form,
        details: form.details.trim() || undefined,
      });
      setForm(emptyForm);
      setMessage('Copyright notice submitted for review.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not submit copyright notice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0070f3]/15">
            <FileWarning className="h-5 w-5 text-[#66a8ff]" />
          </div>
          <div>
            <h1 className="font-unbounded text-2xl text-white">Copyright Notice</h1>
            <p className="text-sm text-gray-400">Submit a {SOCIAL_PRODUCT_NAME} copyright concern for admin review.</p>
          </div>
        </div>

        {(message || error) && (
          <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
            {error || message}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4 rounded-xl border border-white/10 bg-surface p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input required value={form.claimant_name} onChange={(e) => update('claimant_name', e.target.value)} placeholder="Claimant name" className="bg-surface-elevated border-white/10 text-white" />
            <Input required type="email" value={form.claimant_email} onChange={(e) => update('claimant_email', e.target.value)} placeholder="Claimant email" className="bg-surface-elevated border-white/10 text-white" />
          </div>
          <Input required value={form.rights_owner} onChange={(e) => update('rights_owner', e.target.value)} placeholder="Rights owner" className="bg-surface-elevated border-white/10 text-white" />
          <Textarea required value={form.work_description} onChange={(e) => update('work_description', e.target.value)} placeholder="Describe the copyrighted work" className="min-h-[120px] bg-surface-elevated border-white/10 text-white" />
          <div className="grid gap-4 sm:grid-cols-[0.45fr_1fr]">
            <select value={form.target_type} onChange={(e) => update('target_type', e.target.value)} className="rounded-md border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-white">
              <option value="post">Post</option>
              <option value="comment">Comment</option>
              <option value="artist">Artist page</option>
            </select>
            <Input required value={form.target_id} onChange={(e) => update('target_id', e.target.value)} placeholder="Content ID from the page or report dialog" className="bg-surface-elevated border-white/10 text-white" />
          </div>
          <Input required value={form.target_url} onChange={(e) => update('target_url', e.target.value)} placeholder="URL of the allegedly infringing content" className="bg-surface-elevated border-white/10 text-white" />
          <Textarea value={form.details} onChange={(e) => update('details', e.target.value)} placeholder="Optional additional details" className="min-h-[90px] bg-surface-elevated border-white/10 text-white" />
          <label className="flex items-start gap-3 text-sm text-gray-300">
            <Checkbox checked={form.statement_good_faith} onCheckedChange={(checked) => update('statement_good_faith', Boolean(checked))} />
            <span>I have a good-faith belief that the disputed use is not authorized by the copyright owner, its agent, or the law.</span>
          </label>
          <label className="flex items-start gap-3 text-sm text-gray-300">
            <Checkbox checked={form.statement_accuracy} onCheckedChange={(checked) => update('statement_accuracy', Boolean(checked))} />
            <span>The information in this notice is accurate, and I am authorized to act on behalf of the rights owner.</span>
          </label>
          <Input required value={form.signature} onChange={(e) => update('signature', e.target.value)} placeholder="Electronic signature" className="bg-surface-elevated border-white/10 text-white" />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Link to="/dmca" className="text-sm text-[#66a8ff] hover:text-white">Read the DMCA Policy</Link>
            <Button type="submit" disabled={saving || !form.statement_good_faith || !form.statement_accuracy} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Submit Notice
            </Button>
          </div>
        </form>
      </div>
    </Layout>
  );
}

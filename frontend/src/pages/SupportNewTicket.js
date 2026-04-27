import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { ticketsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '../components/ui/select';
import { ArrowLeft, Loader2 } from 'lucide-react';

const categories = [
  { value: 'general', label: 'General Question' },
  { value: 'distribution', label: 'Distribution Issue' },
  { value: 'payment', label: 'Payment/Royalties' },
  { value: 'technical', label: 'Technical Problem' },
  { value: 'account', label: 'Account Issue' }
];

export default function SupportNewTicket() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (authLoading) {
    return (
      <Layout>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="rounded-xl border border-white/10 bg-surface p-8 text-gray-400">Loading support options...</div>
        </div>
      </Layout>
    );
  }

  if (!user) {
    return (
      <Layout>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Link to="/support">
            <Button variant="ghost" className="text-gray-400 hover:text-white mb-6">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back To Support
            </Button>
          </Link>

          <div className="rounded-xl border border-white/10 bg-surface p-8">
            <h1 className="font-unbounded text-3xl text-white mb-2">Open A New Ticket</h1>
            <p className="text-gray-400 mb-6">
              Public support is available without logging in. For a private ticket thread tied to your account, sign in first.
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="mailto:support@therecordbase.com">
                <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  Email Support
                </Button>
              </a>
              <Link to="/login">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Sign In
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  const handleCreate = async () => {
    setError('');
    if (!subject.trim() || !message.trim() || !category) {
      setError('All fields are required');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await ticketsAPI.create({
        subject: subject.trim(),
        message: message.trim(),
        category,
      });
      navigate(`/support/tickets/${data.id}`);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link to="/support">
          <Button variant="ghost" className="text-gray-400 hover:text-white mb-6">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back To Support
          </Button>
        </Link>

        <div className="rounded-xl border border-white/10 bg-surface p-8">
          <h1 className="font-unbounded text-3xl text-white mb-2">Open A New Ticket</h1>
          <p className="text-gray-400 mb-8">This opens as its own support thread so you can come back to it anytime.</p>

          {error && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-6">
              {error}
            </div>
          )}

          <div className="space-y-5">
            <div>
              <Label className="text-gray-300">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent className="bg-surface border-white/10">
                  {categories.map((cat) => (
                    <SelectItem key={cat.value} value={cat.value} className="text-white">
                      {cat.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-gray-300">Subject</Label>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief description of your issue"
                className="mt-1 bg-surface-elevated border-white/10 text-white"
              />
            </div>

            <div>
              <Label className="text-gray-300">Message</Label>
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe your issue in detail..."
                rows={8}
                className="mt-1 bg-surface-elevated border-white/10 text-white resize-none"
              />
            </div>

            <Button onClick={handleCreate} disabled={submitting} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Opening Ticket...
                </>
              ) : (
                'Create Ticket'
              )}
            </Button>
          </div>
        </div>
      </div>
    </Layout>
  );
}

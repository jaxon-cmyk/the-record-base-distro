import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { motion } from 'framer-motion';
import { Captions, CheckCircle2, Loader2, Search, XCircle } from 'lucide-react';

export default function AdminLyrics() {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [reviewNotes, setReviewNotes] = useState({});
  const [actionLoading, setActionLoading] = useState('');

  const loadSubmissions = useCallback(async (status = statusFilter) => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getLyrics(status === 'all' ? undefined : status);
      setSubmissions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load lyrics submissions:', err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const handleReview = async (submissionId, status) => {
    setActionLoading(submissionId);
    try {
      await adminAPI.updateLyrics(submissionId, {
        status,
        notes: reviewNotes[submissionId] || '',
      });
      await loadSubmissions();
    } catch (err) {
      console.error('Failed to update lyrics submission:', err);
    } finally {
      setActionLoading('');
    }
  };

  const filtered = submissions.filter((submission) => {
    const haystack = [
      submission.release_title,
      submission.track_title,
      submission.user_email,
      submission.lyrics,
    ].join(' ').toLowerCase();
    return haystack.includes(search.toLowerCase());
  });

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <Captions className="w-5 h-5 text-[#66a8ff]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white">Lyrics Review</h1>
              <p className="text-sm text-gray-400">Approve or reject user-submitted lyrics before they go live.</p>
            </div>
          </div>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44 bg-surface border-white/10 text-white">
              <SelectValue placeholder="Filter status" />
            </SelectTrigger>
            <SelectContent className="bg-surface border-white/10">
              <SelectItem value="pending" className="text-white">Pending</SelectItem>
              <SelectItem value="approved" className="text-white">Approved</SelectItem>
              <SelectItem value="rejected" className="text-white">Rejected</SelectItem>
              <SelectItem value="all" className="text-white">All</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="relative mb-6 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search lyrics submissions..."
            className="pl-10 bg-surface border-white/10 text-white"
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-surface p-10 text-center text-gray-400">
            No lyrics submissions found.
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((submission, index) => (
              <motion.div
                key={submission.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className="rounded-lg border border-white/10 bg-surface p-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start gap-6">
                  <div className="lg:w-64 shrink-0 space-y-2">
                    <p className="text-white font-medium">{submission.release_title}</p>
                    <p className="text-sm text-gray-400">
                      {submission.track_title ? `Track ${submission.track_number}: ${submission.track_title}` : 'Release-level lyrics'}
                    </p>
                    <p className="text-xs text-gray-500">{submission.user_email}</p>
                    <p className="text-xs text-gray-500">{new Date(submission.created_at).toLocaleString()}</p>
                    <p className={`text-xs uppercase tracking-[0.2em] ${
                      submission.status === 'approved'
                        ? 'text-emerald-300'
                        : submission.status === 'rejected'
                        ? 'text-red-300'
                        : 'text-amber-300'
                    }`}>
                      {submission.status}
                    </p>
                  </div>

                  <div className="flex-1">
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-4 text-sm text-gray-200 whitespace-pre-wrap">
                      {submission.lyrics}
                    </div>
                    <Textarea
                      value={reviewNotes[submission.id] ?? submission.admin_notes ?? ''}
                      onChange={(event) => setReviewNotes((current) => ({ ...current, [submission.id]: event.target.value }))}
                      placeholder="Optional admin notes"
                      className="mt-4 bg-surface-elevated border-white/10 text-white min-h-24"
                    />
                  </div>

                  <div className="lg:w-48 flex flex-col gap-3">
                    <Button
                      onClick={() => handleReview(submission.id, 'approved')}
                      disabled={actionLoading === submission.id}
                      className="bg-emerald-500 hover:bg-emerald-600 text-white"
                    >
                      {actionLoading === submission.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                      Approve
                    </Button>
                    <Button
                      onClick={() => handleReview(submission.id, 'rejected')}
                      disabled={actionLoading === submission.id}
                      variant="outline"
                      className="border-red-500/30 text-red-300 hover:bg-red-500/10"
                    >
                      <XCircle className="w-4 h-4 mr-2" />
                      Reject
                    </Button>
                    <Button
                      onClick={() => handleReview(submission.id, 'pending')}
                      disabled={actionLoading === submission.id}
                      variant="ghost"
                      className="text-gray-300 hover:text-white hover:bg-white/5"
                    >
                      Return To Pending
                    </Button>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}

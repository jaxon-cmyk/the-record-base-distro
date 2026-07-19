import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '../../components/ui/dialog';
import { motion } from 'framer-motion';
import { ExternalLink, Loader2, Mail, Search, Send, Sparkles } from 'lucide-react';

const statusOptions = [
  { value: 'pending', label: 'Pending', color: 'text-amber-300' },
  { value: 'approved', label: 'Approved', color: 'text-emerald-300' },
  { value: 'rejected', label: 'Rejected', color: 'text-red-300' },
];

const typeLabels = {
  youtube_oac: 'YouTube OAC',
  spotify_verification: 'Spotify Verification',
  fixer_request: 'Fixer Request',
  spotify_promo: 'Spotify Free Campaign',
  playlist_pitch: 'Playlist Prioritizing',
};

export default function AdminSpecialAccess() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [responseTemplates, setResponseTemplates] = useState([]);
  const [reviewRequest, setReviewRequest] = useState(null);
  const [reviewStatus, setReviewStatus] = useState('pending');
  const [reviewTemplateKey, setReviewTemplateKey] = useState('custom');
  const [reviewMessage, setReviewMessage] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');
  const [reviewSuccessTone, setReviewSuccessTone] = useState('success');

  const loadRequests = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getSpecialAccessRequests();
      setRequests(Array.isArray(data) ? data : []);
      try {
        const { data: templateData } = await adminAPI.getSpecialAccessResponseTemplates();
        setResponseTemplates(Array.isArray(templateData) ? templateData : []);
      } catch (templateErr) {
        console.error('Failed to load special access response templates:', templateErr);
      }
    } catch (err) {
      console.error('Failed to load special access requests:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const filteredRequests = useMemo(() => {
    return requests.filter((request) => {
      if (typeFilter !== 'all' && request.type !== typeFilter) return false;
      if (statusFilter !== 'all' && request.status !== statusFilter) return false;
      const haystack = [
        request.user_email,
        request.release_title,
        request.details,
        request.platform,
        request.issue_type,
        typeLabels[request.type] || request.type,
      ].join(' ').toLowerCase();
      return haystack.includes(search.toLowerCase());
    });
  }, [requests, typeFilter, statusFilter, search]);

  const getMatchingTemplates = (requestRecord, status) => responseTemplates.filter((template) => {
    const requestTypes = template.request_types || [];
    const statuses = template.statuses || [];
    return (requestTypes.includes('*') || requestTypes.includes(requestRecord?.type)) && statuses.includes(status);
  });

  const openResponseComposer = (requestRecord, status) => {
    const matchingTemplates = getMatchingTemplates(requestRecord, status);
    const defaultTemplate = status === 'rejected'
      ? null
      : (matchingTemplates.find((template) => (template.request_types || []).includes(requestRecord.type)) || matchingTemplates[0]);
    setReviewRequest(requestRecord);
    setReviewStatus(status);
    setReviewTemplateKey(defaultTemplate?.key || 'custom');
    setReviewMessage(defaultTemplate?.message || '');
    setReviewError('');
    setReviewSuccess('');
    setReviewSuccessTone('success');
  };

  const handleTemplateChange = (templateKey) => {
    setReviewTemplateKey(templateKey);
    if (templateKey === 'custom') {
      setReviewMessage('');
      return;
    }
    const template = responseTemplates.find((item) => item.key === templateKey);
    setReviewMessage(template?.message || '');
  };

  const handleSendResponse = async () => {
    if (!reviewRequest || !reviewMessage.trim()) {
      setReviewError('Choose a template or write a message before sending.');
      return;
    }

    setUpdating(reviewRequest.id);
    setReviewError('');
    setReviewSuccess('');
    try {
      const { data } = await adminAPI.updateSpecialAccessRequest(reviewRequest.id, {
        status: reviewStatus,
        template_key: reviewTemplateKey === 'custom' ? null : reviewTemplateKey,
        message: reviewMessage.trim(),
      });
      await loadRequests();
      setReviewSuccess(
        data?.email_sent
          ? 'Response sent by email and saved to the request.'
          : data?.notification_sent
            ? 'Response saved and sent as an in-app notification. Email was not sent.'
            : 'Response saved, but email and in-app delivery both failed. Please retry or contact the artist another way.',
      );
      setReviewSuccessTone(data?.email_sent || data?.notification_sent ? 'success' : 'error');
      setReviewRequest(null);
    } catch (err) {
      console.error('Failed to update special access request:', err);
      const detail = err.response?.data?.detail;
      const detailMessage = typeof detail === 'string'
        ? detail
        : Array.isArray(detail)
          ? detail.map((item) => item?.msg).filter(Boolean).join(' ')
          : '';
      setReviewError(detailMessage || 'Failed to send this response.');
    } finally {
      setUpdating('');
    }
  };

  const matchingReviewTemplates = reviewRequest ? getMatchingTemplates(reviewRequest, reviewStatus) : [];

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#66a8ff]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-special-access-title">
                Special Access Requests
              </h1>
              <p className="text-sm text-gray-400">Review requests and send clear, reusable responses to the artist.</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-full sm:w-52 bg-surface border-white/10 text-white">
                <SelectValue placeholder="Filter type" />
              </SelectTrigger>
              <SelectContent className="bg-surface border-white/10">
                <SelectItem value="all" className="text-white">All Types</SelectItem>
                {Object.entries(typeLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value} className="text-white">{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-44 bg-surface border-white/10 text-white">
                <SelectValue placeholder="Filter status" />
              </SelectTrigger>
              <SelectContent className="bg-surface border-white/10">
                <SelectItem value="all" className="text-white">All Statuses</SelectItem>
                {statusOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value} className="text-white">{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="relative mb-6 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search requests..." className="pl-10 bg-surface border-white/10 text-white" />
        </div>

        {reviewSuccess && (
          <div className={`mb-6 rounded-lg border px-4 py-3 text-sm ${reviewSuccessTone === 'error' ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
            {reviewSuccess}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-surface p-10 text-center text-gray-400">
            No matching special access requests found.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRequests.map((request, index) => (
              <motion.div
                key={request.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className="rounded-lg border border-white/10 bg-surface p-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start gap-6">
                  <div className="lg:w-64 shrink-0">
                    <p className="text-white font-medium">{typeLabels[request.type] || request.type}</p>
                    <p className="text-sm text-gray-400 mt-1">{request.release_title || 'Untitled release'}</p>
                    <p className="text-xs text-gray-500 mt-2">{request.user_email}</p>
                    <p className="text-xs text-gray-500 mt-1">{new Date(request.created_at).toLocaleString()}</p>
                  </div>

                  <div className="flex-1 space-y-3">
                    {request.channel_id && (
                      <p className="text-sm text-gray-200">Channel ID: <span className="font-mono text-white">{request.channel_id}</span></p>
                    )}
                    {request.spotify_uri && (
                      <p className="text-sm text-gray-200">Spotify URI: <span className="font-mono text-white">{request.spotify_uri}</span></p>
                    )}
                    {request.platform && (
                      <p className="text-sm text-gray-200">Platform: <span className="text-white">{request.platform.replace(/_/g, ' ')}</span></p>
                    )}
                    {request.issue_type && (
                      <p className="text-sm text-gray-200">Issue Type: <span className="text-white">{request.issue_type.replace(/_/g, ' ')}</span></p>
                    )}
                    {request.details && (
                      <div className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-200 whitespace-pre-wrap">
                        {request.details}
                      </div>
                    )}
                    {request.topic_link && (
                      <a href={request.topic_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm text-[#66a8ff] hover:text-white">
                        Open topic link
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    {request.response_message && (
                      <div className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/10 px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9fc8ff]">Last response sent</p>
                          <p className={`text-xs ${request.response_email_sent ? 'text-emerald-300' : request.response_notification_sent ? 'text-amber-300' : 'text-red-300'}`}>
                            {request.response_email_sent
                              ? 'Email sent'
                              : request.response_notification_sent
                                ? 'In-app sent'
                                : 'Delivery failed'}
                          </p>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-200">{request.response_message}</p>
                        {request.response_template_key && (
                          <p className="mt-2 text-xs text-gray-500">Template: {request.response_template_key.replace(/_/g, ' ')}</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="lg:w-44 shrink-0">
                    <Select value={request.status} onValueChange={(value) => openResponseComposer(request, value)} disabled={updating === request.id}>
                      <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                        {updating === request.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <SelectValue placeholder="Set status" />}
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {statusOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value} className="text-white">
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="mt-3 space-y-2">
                      {statusOptions.map((option) => (
                        <Button
                          key={option.value}
                          type="button"
                          variant="ghost"
                          onClick={() => openResponseComposer(request, option.value)}
                          disabled={updating === request.id || request.status === option.value}
                          className={`w-full justify-start ${option.color} hover:bg-white/5`}
                        >
                          {option.label}
                        </Button>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => openResponseComposer(request, request.status || 'pending')}
                        disabled={updating === request.id}
                        className="w-full justify-start border-[#0070f3]/25 bg-[#0070f3]/10 text-[#9fc8ff] hover:bg-[#0070f3]/20"
                      >
                        <Mail className="mr-2 h-4 w-4" />
                        Send Message
                      </Button>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        <Dialog open={Boolean(reviewRequest)} onOpenChange={(open) => !open && setReviewRequest(null)}>
          <DialogContent className="max-w-2xl border-white/10 bg-surface text-white">
            <DialogHeader>
              <DialogTitle className="font-unbounded text-xl">
                Send {reviewStatus.replace(/_/g, ' ')} response
              </DialogTitle>
              <DialogDescription className="text-gray-400">
                The message is saved on the request, emailed to the artist when email is configured, and added to their in-app notifications.
              </DialogDescription>
            </DialogHeader>

            {reviewRequest && (
              <div className="space-y-5">
                <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                  <p className="text-sm font-medium text-white">{typeLabels[reviewRequest.type] || reviewRequest.type}</p>
                  <p className="mt-1 text-sm text-gray-400">{reviewRequest.release_title || 'Untitled release'} · {reviewRequest.user_email}</p>
                </div>

                <div>
                  <p className="mb-2 text-sm text-gray-300">Response template</p>
                  <Select value={reviewTemplateKey} onValueChange={handleTemplateChange}>
                    <SelectTrigger className="border-white/10 bg-surface-elevated text-white">
                      <SelectValue placeholder="Choose a template" />
                    </SelectTrigger>
                    <SelectContent className="border-white/10 bg-surface">
                      <SelectItem value="custom" className="text-white">Custom message</SelectItem>
                      {matchingReviewTemplates.map((template) => (
                        <SelectItem key={template.key} value={template.key} className="text-white">
                          {template.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {reviewStatus === 'rejected' && reviewRequest.type === 'youtube_oac' && (
                    <p className="mt-2 text-xs leading-5 text-[#9fc8ff]">
                      For a Release - Topic URL, choose “OAC - Release / Topic channel is not eligible.”
                    </p>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-sm text-gray-300">Message to artist</p>
                  <Textarea
                    value={reviewMessage}
                    onChange={(event) => setReviewMessage(event.target.value)}
                    placeholder="Choose a template or write the response here."
                    maxLength={500}
                    className="min-h-56 border-white/10 bg-surface-elevated text-white"
                  />
                  <div className="mt-2 flex items-center justify-between gap-3 text-xs text-gray-500">
                    <p>You can edit any template before it is sent.</p>
                    <p>{reviewMessage.length}/500</p>
                  </div>
                </div>

                {reviewError && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                    {reviewError}
                  </div>
                )}

                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                  <Button type="button" variant="outline" onClick={() => setReviewRequest(null)} className="border-white/10 text-white hover:bg-white/5">
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    onClick={handleSendResponse}
                    disabled={updating === reviewRequest.id || !reviewMessage.trim()}
                    className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                  >
                    {updating === reviewRequest.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    Send Response
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}

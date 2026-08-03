import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/textarea';
import { Loader2, Mail, RefreshCw } from 'lucide-react';

export default function AdminStaffHelp() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [responses, setResponses] = useState({});
  const [sendingId, setSendingId] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getStaffHelp();
      setRequests(data || []);
    } catch (error) {
      console.error('Failed to load Staff Help:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const sendResponse = async (item) => {
    const response = (responses[item.id] || '').trim();
    if (response.length < 10 || sendingId) return;
    if (!window.confirm(`Email these instructions to ${item.staff_name || item.staff_email}?`)) return;
    setSendingId(item.id);
    try {
      await adminAPI.respondToStaffHelp(item.id, { response, close_request: true });
      setResponses((current) => ({ ...current, [item.id]: '' }));
      await loadRequests();
    } catch (error) {
      console.error('Failed to respond to Staff Help:', error);
    } finally {
      setSendingId('');
    }
  };

  return (
    <Layout>
      <div className="mx-auto w-full max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <p className="text-sm text-amber-200">Leadership queue</p>
            <h1 className="mt-2 font-unbounded text-3xl font-semibold text-white">Staff Help</h1>
          </div>
          <Button type="button" variant="outline" onClick={loadRequests} disabled={loading} className="border-white/10 text-white hover:bg-white/5" title="Refresh">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" /></div>
        ) : requests.length === 0 ? (
          <p className="py-20 text-center text-gray-400">No Staff Help requests.</p>
        ) : (
          <div className="divide-y divide-white/10">
            {requests.map((item) => {
              const isOpen = item.status === 'open';
              return (
                <section key={item.id} className="py-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-white">{item.staff_name || item.staff_email}</h2>
                      <p className="mt-1 text-sm text-gray-400">{item.staff_title || item.staff_role} · {item.staff_department || 'General'} · {item.staff_email}</p>
                    </div>
                    <span className={`border px-2.5 py-1 text-xs uppercase tracking-[0.14em] ${isOpen ? 'border-amber-400/30 bg-amber-500/10 text-amber-200' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'}`}>
                      {item.status}
                    </span>
                  </div>
                  <div className="mt-4 border-l-2 border-[#0070f3]/50 pl-4 text-sm leading-6 text-white whitespace-pre-wrap">{item.reason}</div>
                  {Array.isArray(item.conversation) && item.conversation.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-white/5 pt-4">
                      {item.conversation.map((message, index) => (
                        <p key={`${message.role}-${index}`} className={message.role === 'assistant' ? 'text-sm text-gray-300' : 'text-sm text-gray-500'}>{message.role === 'assistant' ? 'Staff Helper' : 'Staff'}: {message.content}</p>
                      ))}
                    </div>
                  )}
                  {isOpen ? (
                    <div className="mt-5">
                      <Textarea
                        value={responses[item.id] || ''}
                        onChange={(event) => setResponses((current) => ({ ...current, [item.id]: event.target.value }))}
                        placeholder="Tell the staff member what they need to do next..."
                        className="min-h-28 border-white/10 bg-white/[0.03] text-white"
                      />
                      <div className="mt-3 flex justify-end">
                        <Button type="button" onClick={() => sendResponse(item)} disabled={sendingId === item.id || (responses[item.id] || '').trim().length < 10} className="bg-[#0070f3] hover:bg-[#0060d3]">
                          {sendingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                          Email Next Steps
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 text-sm text-gray-300 whitespace-pre-wrap">{item.leadership_response}</div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}

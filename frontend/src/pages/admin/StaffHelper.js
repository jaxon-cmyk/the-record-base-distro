import { useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { Loader2, Send, Sparkles } from 'lucide-react';

export default function AdminStaffHelper() {
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [escalationOpen, setEscalationOpen] = useState(false);
  const [escalationReason, setEscalationReason] = useState('');
  const [escalating, setEscalating] = useState(false);
  const [escalationStatus, setEscalationStatus] = useState('');

  const sendMessage = async () => {
    const question = draft.trim();
    if (!question || loading) return;
    const history = messages.map(({ role, content }) => ({ role, content }));
    const nextMessages = [...messages, { role: 'user', content: question }];
    setMessages(nextMessages);
    setDraft('');
    setLoading(true);
    try {
      const { data } = await adminAPI.askStaffHelper({ question, history });
      setMessages([...nextMessages, { role: 'assistant', content: data.answer || 'No answer returned.' }]);
      if (data.escalation_recommended) {
        setEscalationOpen(true);
        setEscalationStatus('Staff Helper recommends a higher-up handoff. Answer its questions below, then send the escalation.');
      }
    } catch (error) {
      console.error('Staff Helper failed:', error);
      setMessages([...nextMessages, { role: 'assistant', content: 'Staff Helper is unavailable right now. Escalate to a higher up if you need a decision.' }]);
    } finally {
      setLoading(false);
    }
  };

  const sendEscalation = async () => {
    const reason = escalationReason.trim();
    if (reason.length < 10 || escalating) return;
    if (!window.confirm('Send this Staff Helper escalation to Jaxon and Boone?')) return;
    setEscalating(true);
    setEscalationStatus('');
    try {
      await adminAPI.escalateStaffHelper({
        reason,
        history: messages.map(({ role, content }) => ({ role, content })),
      });
      setEscalationStatus('Sent to Jaxon and Boone.');
      setEscalationReason('');
    } catch (error) {
      console.error('Staff Helper escalation failed:', error);
      setEscalationStatus(error.response?.data?.detail || 'The escalation could not be sent.');
    } finally {
      setEscalating(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
        <div className="border-b border-white/10 pb-5">
          <div className="flex items-center gap-2 text-[#66a8ff]">
            <Sparkles className="h-5 w-5" />
            <span className="text-sm font-medium">Gemini</span>
          </div>
          <h1 className="mt-3 font-unbounded text-3xl font-semibold text-white">Staff Helper</h1>
        </div>

        <div className="min-h-[420px] space-y-4 border-y border-white/10 py-5">
          {messages.length === 0 ? (
            <p className="text-sm text-gray-400">Ask about a workflow, review step, rights check, or internal tool.</p>
          ) : messages.map((message, index) => (
            <div key={`${message.role}-${index}`} className={message.role === 'assistant' ? 'border-l-2 border-[#0070f3]/60 pl-4 text-sm leading-6 text-white whitespace-pre-wrap' : 'text-sm leading-6 text-gray-400 whitespace-pre-wrap'}>
              {message.content}
            </div>
          ))}
          {loading && <div className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Thinking</div>}
        </div>

        <div className="flex gap-2">
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Ask Staff Helper..."
            className="border-white/10 bg-white/[0.03] text-white"
          />
          <Button type="button" size="icon" onClick={sendMessage} disabled={!draft.trim() || loading} className="shrink-0 bg-[#0070f3] hover:bg-[#0060d3]" title="Send">
            <Send className="h-4 w-4" />
          </Button>
        </div>

        <div className="border-t border-white/10 pt-5">
          <Button type="button" variant="outline" onClick={() => setEscalationOpen((current) => !current)} className="border-amber-400/40 text-amber-200 hover:bg-amber-500/10">
            Get Help From a Higher Up
          </Button>
          {escalationOpen && (
            <div className="mt-3 space-y-3">
              <Textarea
                value={escalationReason}
                onChange={(event) => setEscalationReason(event.target.value)}
                placeholder="What do you need help with, and what outcome do you need?"
                className="min-h-28 border-white/10 bg-white/[0.03] text-white"
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" onClick={sendEscalation} disabled={escalating || escalationReason.trim().length < 10} className="bg-amber-500 text-black hover:bg-amber-400">
                  {escalating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Send to Jaxon and Boone
                </Button>
                {escalationStatus && <p className="text-sm text-gray-300">{escalationStatus}</p>}
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}

import { useEffect, useRef, useState } from 'react';
import { adminAPI } from '../lib/api';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';

export default function UserEmailComposer({ userRecord, onClose }) {
  const [options, setOptions] = useState(null);
  const [fromEmail, setFromEmail] = useState('');
  const [customEmail, setCustomEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(null);
  const [attempted, setAttempted] = useState(false);
  const sendingRef = useRef(false);
  const requestId = useRef(null);
  if (!requestId.current) requestId.current = window.crypto.randomUUID();

  useEffect(() => {
    let active = true;
    adminAPI.getUserEmailOptions(userRecord.id).then(({ data }) => {
      if (active) setOptions(data);
    }).catch(err => {
      if (active) setError(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Could not load email options. Close and reopen to try again.');
    });
    return () => { active = false; };
  }, [userRecord.id]);

  const effectiveFromEmail = fromEmail === '__custom__' ? customEmail.trim().toLowerCase() : fromEmail;
  const customInvalid = fromEmail === '__custom__' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveFromEmail);
  const sender = options?.sender_options?.find(item => item.address === effectiveFromEmail);
  const effectiveSenderName = senderName.trim() || sender?.display_name || 'TRB Support';
  const send = async (event) => {
    event.preventDefault();
    if (sendingRef.current || !options || sent || customInvalid) return;
    sendingRef.current = true;
    setSending(true);
    setAttempted(true);
    setError('');
    try {
      const { data } = await adminAPI.sendUserEmail(userRecord.id, {
        from_name: effectiveSenderName, subject: subject.trim(), message: message.trim(), recipient_email: options.recipient_email,
        request_id: requestId.current, ...(effectiveFromEmail ? { from_email: effectiveFromEmail } : {}),
      });
      setSent(data);
    } catch (err) {
      setError(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Sending was not confirmed. Check Sent mail before composing another email.');
      // Validation and permission failures happen before the send is reserved.
      if ([400, 403, 404, 422].includes(err.response?.status)) setAttempted(false);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };
  const fieldClass = 'w-full rounded-md border border-white/15 bg-[#141414] px-3 py-2 text-sm text-white';
  return (
    <Dialog open onOpenChange={open => { if (!open && !sending) onClose(); }}>
      <DialogContent className="bg-[#0d0d0d] border-white/10 text-white sm:max-w-xl max-h-[90vh] overflow-y-auto" onEscapeKeyDown={event => { if (sending) event.preventDefault(); }} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Email {userRecord.name || userRecord.artist_name || 'user'}</DialogTitle>
          <DialogDescription>Send a personal message from an authorized TRB address.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {sent ? <div role="status" className="space-y-4">
          <p>Email accepted for sending to {sent.recipient_email} from {sent.from_email}.</p>
          <Button onClick={onClose}>Done</Button>
        </div> : !options ? <p className="text-sm text-gray-400">{error ? 'Email options unavailable.' : 'Loading email options…'}</p> : (
          <form onSubmit={send} className="space-y-4">
            <div><span className="text-sm text-gray-400">To</span><p className="break-all text-sm">{options.recipient_email}</p></div>
            <label className="block text-sm">From
              <select aria-label="From" className={`${fieldClass} mt-1`} value={fromEmail} onChange={event => setFromEmail(event.target.value)} disabled={sending || attempted}>
                <option value="">TRB default — {options.default_sender}</option>
                <option value="__custom__">Custom email address…</option>
                {options.sender_options.map(item => <option key={item.address} value={item.address}>{item.display_name} — {item.address}{item.mailbox_type === 'private' ? ' (Personal)' : ''}</option>)}
              </select>
            </label>
            {fromEmail === '__custom__' && <label className="block text-sm">Custom sender email
              <Input type="email" aria-label="Custom sender email" placeholder="name@therecordbase.com" value={customEmail} onChange={event => setCustomEmail(event.target.value)} required disabled={sending || attempted} className="mt-1 bg-[#141414] border-white/15" />
              <span className="block mt-1 text-xs text-gray-400">Use an @therecordbase.com address. Existing mailbox permissions still apply.</span>
            </label>}
            <label className="block text-sm">Sender name
              <Input aria-label="Sender name" placeholder={sender?.display_name || 'TRB Support'} value={senderName} onChange={event => setSenderName(event.target.value)} maxLength={120} disabled={sending || attempted} className="mt-1 bg-[#141414] border-white/15" />
            </label>
            <div className="rounded-md border border-white/10 bg-white/5 p-3 text-sm break-words"><span className="block text-xs text-gray-400">Recipient sees</span><strong className="block mt-1">{effectiveSenderName}</strong><span className="text-gray-400">{effectiveFromEmail || options.default_sender}</span></div>
            <label className="block text-sm">Subject
              <Input aria-label="Subject" value={subject} onChange={event => setSubject(event.target.value)} maxLength={200} required disabled={sending || attempted} className="mt-1 bg-[#141414] border-white/15" />
            </label>
            <label className="block text-sm">Message
              <textarea aria-label="Message" className={`${fieldClass} mt-1 min-h-[180px] resize-y`} value={message} onChange={event => setMessage(event.target.value)} maxLength={50000} required disabled={sending || attempted} />
            </label>
            {sender?.signature && <details className="text-sm text-gray-400"><summary>Signature added automatically</summary><p className="whitespace-pre-wrap mt-2">{sender.signature}</p></details>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" disabled={sending} onClick={onClose}>Close</Button>
              <Button type="submit" disabled={sending || customInvalid || !subject.trim() || !message.trim()}>{sending ? 'Sending…' : attempted ? 'Check send status' : 'Send email'}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

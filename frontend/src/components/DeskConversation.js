import { useEffect, useRef } from 'react';
import { MessageSquare } from 'lucide-react';

export function DeskConversation({ ticket, staffView = false }) {
  const scrollRef = useRef(null);
  const messages = ticket.messages?.length ? ticket.messages : ticket.message ? [{ id: `${ticket.id}-original`, message: ticket.message, created_at: ticket.created_at, is_admin_reply: false }] : [];

  useEffect(() => {
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }, [ticket.id, messages.length]);

  return (
    <div className="desk-messages" ref={scrollRef} role="log" aria-label="Ticket conversation" tabIndex={0}>
      {messages.length === 0 ? <div className="desk-empty">
        <MessageSquare size={24} />
        <p>No messages in this conversation yet.</p>
      </div> : messages.map((entry) => {
        const isStaff = Boolean(entry.is_admin_reply);
        const sender = isStaff ? entry.sender_name || 'TRB Desk' : staffView ? ticket.user_name || ticket.user_email || 'Artist' : 'You';
        return (
          <article key={entry.id} className={`desk-message ${isStaff ? 'from-staff' : ''}`}>
            <div className="desk-message-heading">
              <span className="desk-avatar">
                {isStaff ? 'TRB' : sender.slice(0, 2).toUpperCase()}
              </span>
              <strong>
                {sender}
              </strong>
              <span className="desk-message-role">
                {isStaff ? 'Support team' : 'Artist'}
              </span>
              <time dateTime={entry.created_at}>
                {entry.created_at ? new Date(entry.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}
              </time>
            </div>
            {isStaff && entry.from_email && <div className="desk-message-from">From {entry.from_email}{staffView && entry.email_delivery_status === 'failed' ? ' · Email not sent' : ''}</div>}
            <p>
              {entry.message}
            </p>
          </article>
        );
      })}
    </div>
  );
}

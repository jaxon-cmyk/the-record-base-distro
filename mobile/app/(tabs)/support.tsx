import { useEffect, useState } from 'react';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { getTickets } from '@/api/mobile';
import { openRecordBase } from '@/lib/links';
import type { Ticket } from '@/types';

export default function SupportScreen() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setTickets(await getTickets());
    } catch {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <AppText size={30} weight="800">Support</AppText>
      <AppText muted>Tickets, release context, and replies from the TRB support workflow.</AppText>
      <Button title="Open new ticket" onPress={() => openRecordBase('/support')} />
      {tickets.map((ticket) => (
        <Card key={ticket.id} style={{ gap: 6 }}>
          <AppText weight="800">{ticket.subject || 'Support ticket'}</AppText>
          <AppText muted>{ticket.category || 'General Support'} · {ticket.status || 'open'}</AppText>
        </Card>
      ))}
      {!loading && tickets.length === 0 ? (
        <EmptyState title="No tickets loaded" body="Open the support portal to create or manage tickets while mobile support endpoints are connected." actionLabel="Open Support" onAction={() => openRecordBase('/support')} />
      ) : null}
    </Screen>
  );
}

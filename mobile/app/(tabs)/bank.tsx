import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { getBankSummary } from '@/api/mobile';
import { openRecordBase } from '@/lib/links';
import type { EarningsSummary } from '@/types';

function money(value?: number) {
  return `$${Number(value || 0).toFixed(2)}`;
}

export default function BankScreen() {
  const [summary, setSummary] = useState<EarningsSummary>({});
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setSummary(await getBankSummary());
    } catch {
      setSummary({});
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <AppText size={30} weight="800">Bank</AppText>
      <AppText muted>Royalties, payout status, and earnings snapshots.</AppText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <AppText muted size={12}>Available</AppText>
          <AppText size={26} weight="800">{money(summary.available_balance)}</AppText>
        </Card>
        <Card style={{ flex: 1 }}>
          <AppText muted size={12}>Lifetime</AppText>
          <AppText size={26} weight="800">{money(summary.lifetime_earnings)}</AppText>
        </Card>
      </View>
      <Card style={{ gap: 8 }}>
        <AppText weight="800">Payout status</AppText>
        <AppText muted>{summary.payout_status || 'Connect payout and royalty endpoints for live status.'}</AppText>
        <Button title="Open full bank dashboard" variant="secondary" onPress={() => openRecordBase('/bank')} />
      </Card>
    </Screen>
  );
}

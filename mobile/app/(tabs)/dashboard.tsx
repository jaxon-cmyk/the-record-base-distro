import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { ReleaseCard } from '@/components/ReleaseCard';
import { getReleases } from '@/api/mobile';
import { openRecordBase } from '@/lib/links';
import type { Release } from '@/types';

export default function DashboardScreen() {
  const [releases, setReleases] = useState<Release[]>([]);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setReleases(await getReleases());
    } catch {
      setReleases([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const pending = releases.filter((release) => ['pending', 'processing', 'under_review'].includes(String(release.status))).length;
  const live = releases.filter((release) => ['approved', 'distributed', 'live'].includes(String(release.status))).length;

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <View>
        <AppText size={30} weight="800">Upload Hub</AppText>
        <AppText muted style={{ marginTop: 6 }}>Move your music forward from anywhere.</AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <AppText muted size={12}>Catalog</AppText>
          <AppText size={28} weight="800">{releases.length}</AppText>
        </Card>
        <Card style={{ flex: 1 }}>
          <AppText muted size={12}>Pending</AppText>
          <AppText size={28} weight="800">{pending}</AppText>
        </Card>
        <Card style={{ flex: 1 }}>
          <AppText muted size={12}>Live</AppText>
          <AppText size={28} weight="800">{live}</AppText>
        </Card>
      </View>
      <Card style={{ gap: 12 }}>
        <AppText size={18} weight="800">Quick actions</AppText>
        <Button title="Start an upload" onPress={() => router.push('/upload')} />
        <Button title="Open full dashboard" variant="secondary" onPress={() => openRecordBase('/dashboard')} />
      </Card>
      <View style={{ gap: 12 }}>
        <AppText size={20} weight="800">Recent music</AppText>
        {releases.slice(0, 3).map((release) => (
          <ReleaseCard key={release.id} release={release} onPress={() => router.push(`/release/${release.id}`)} />
        ))}
        {!loading && releases.length === 0 ? (
          <EmptyState title="No releases yet" body="Start an upload on mobile, or open the full Record Base dashboard." actionLabel="Open Upload" onAction={() => openRecordBase('/upload')} />
        ) : null}
      </View>
    </Screen>
  );
}

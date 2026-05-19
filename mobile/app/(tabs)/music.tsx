import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { EmptyState } from '@/components/EmptyState';
import { ReleaseCard } from '@/components/ReleaseCard';
import { getReleases } from '@/api/mobile';
import { openRecordBase } from '@/lib/links';
import type { Release } from '@/types';

export default function MusicScreen() {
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

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <AppText size={30} weight="800">Your Music</AppText>
      <AppText muted>Artwork, release status, codes, and tracks in one mobile catalog.</AppText>
      {releases.map((release) => (
        <ReleaseCard key={release.id} release={release} onPress={() => router.push(`/release/${release.id}`)} />
      ))}
      {!loading && releases.length === 0 ? (
        <EmptyState title="No catalog found" body="If your music is already on TRB, open the full music dashboard while mobile endpoints are connected." actionLabel="Open Music" onAction={() => openRecordBase('/music')} />
      ) : null}
    </Screen>
  );
}

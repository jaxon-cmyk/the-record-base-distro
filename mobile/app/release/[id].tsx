import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { StatusPill } from '@/components/StatusPill';
import { getRelease } from '@/api/mobile';
import { openRecordBase } from '@/lib/links';
import { colors } from '@/theme/colors';
import type { Release } from '@/types';

export default function ReleaseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [release, setRelease] = useState<Release | null>(null);
  const [loading, setLoading] = useState(false);
  const preSaveCount = release?.pre_save_count ?? release?.pre_save_signup_count ?? 0;

  async function load() {
    if (!id) return;
    setLoading(true);
    try {
      setRelease(await getRelease(id));
    } catch {
      setRelease(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  if (!release) {
    return (
      <Screen refreshing={loading} onRefresh={load}>
        <AppText size={28} weight="800">Release</AppText>
        <Card style={{ gap: 12 }}>
          <AppText muted>This release could not be loaded in the mobile app yet.</AppText>
          <Button title="Open on The Record Base" onPress={() => id && openRecordBase(`/upload?releaseId=${encodeURIComponent(id)}`)} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <View style={{ gap: 16 }}>
        {release.artwork_url ? (
          <Image source={{ uri: release.artwork_url }} style={{ width: '100%', aspectRatio: 1, borderRadius: 8, backgroundColor: colors.elevated }} />
        ) : null}
        <View style={{ gap: 8 }}>
          <AppText size={30} weight="800">{release.title}</AppText>
          <AppText muted>{release.primary_artists?.join(', ') || release.artist || 'Artist'}</AppText>
          <StatusPill status={release.status || release.moderation_status} />
        </View>
      </View>
      <Card style={{ gap: 8 }}>
        <AppText weight="800">Codes</AppText>
        <AppText muted>UPC: {release.upc || 'Not assigned'}</AppText>
        <AppText muted>ISRC: {release.isrc || 'See tracks'}</AppText>
        <AppText muted>Release date: {release.release_date || 'Not set'}</AppText>
        <AppText muted>Pre-saves: {preSaveCount.toLocaleString()}</AppText>
      </Card>
      <Card style={{ gap: 10 }}>
        <AppText weight="800">Tracks</AppText>
        {(release.tracks || []).map((track, index) => (
          <View key={track.id || `${track.title}-${index}`} style={{ gap: 2 }}>
            <AppText>{index + 1}. {track.title}</AppText>
            <AppText muted size={12}>ISRC: {track.isrc || 'Not assigned'}</AppText>
          </View>
        ))}
        {!release.tracks?.length ? <AppText muted>No track list loaded.</AppText> : null}
      </Card>
      {release.store_rejection_reason ? (
        <Card style={{ borderColor: colors.danger }}>
          <AppText weight="800" style={{ color: colors.danger }}>Store rejection</AppText>
          <AppText muted>{release.store_rejection_reason}</AppText>
        </Card>
      ) : null}
      <Button title="Open release workflow" onPress={() => openRecordBase(`/upload?releaseId=${encodeURIComponent(release.id)}`)} />
      <Button title="Get support for this release" variant="secondary" onPress={() => openRecordBase('/support')} />
    </Screen>
  );
}

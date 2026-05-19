import { Image, Pressable, View } from 'react-native';
import { AppText } from './AppText';
import { Card } from './Card';
import { StatusPill } from './StatusPill';
import { colors } from '@/theme/colors';
import type { Release } from '@/types';

function artistText(release: Release) {
  return release.artist || release.primary_artists?.join(', ') || 'Artist';
}

export function ReleaseCard({ release, onPress }: { release: Release; onPress?: () => void }) {
  const artwork = release.artwork_url;
  return (
    <Pressable onPress={onPress}>
      <Card style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        {artwork ? (
          <Image source={{ uri: artwork }} style={{ width: 64, height: 64, borderRadius: 6, backgroundColor: colors.elevated }} />
        ) : (
          <View style={{ width: 64, height: 64, borderRadius: 6, backgroundColor: colors.elevated }} />
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <AppText weight="700" numberOfLines={1}>{release.title}</AppText>
          <AppText muted numberOfLines={1}>{artistText(release)}</AppText>
          <StatusPill status={release.status || release.moderation_status} />
        </View>
      </Card>
    </Pressable>
  );
}

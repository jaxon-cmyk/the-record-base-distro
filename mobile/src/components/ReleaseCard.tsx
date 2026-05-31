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
  const preSaveCount = release.pre_save_count ?? release.pre_save_signup_count ?? 0;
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
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <StatusPill status={release.status || release.moderation_status} />
            <AppText size={12} style={{ color: colors.blue }}>
              {preSaveCount.toLocaleString()} pre-save{preSaveCount === 1 ? '' : 's'}
            </AppText>
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

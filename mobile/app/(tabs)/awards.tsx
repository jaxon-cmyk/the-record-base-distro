import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { getAwards } from '@/api/mobile';
import { openRecordBase } from '@/lib/links';
import { colors } from '@/theme/colors';
import type { Award } from '@/types';

export default function AwardsScreen() {
  const [awards, setAwards] = useState<Award[]>([]);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setAwards(await getAwards());
    } catch {
      setAwards([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <AppText size={30} weight="800">Awards</AppText>
      <AppText muted>Earned TRB Awards, public display controls, and badge downloads.</AppText>
      {awards.map((award) => (
        <Card key={award.id} style={{ gap: 6 }}>
          <AppText weight="800">{award.award_name || award.name || award.title || 'TRB Award'}</AppText>
          <AppText muted>{award.release_title || 'Release'}</AppText>
          <AppText size={12} style={{ color: colors.gold }}>{award.status || 'Earned'}</AppText>
        </Card>
      ))}
      {!loading && awards.length === 0 ? (
        <EmptyState title="No awards found" body="Open the full Awards & Badges center to review earned awards and public display settings." actionLabel="Open Awards" onAction={() => openRecordBase('/awards')} />
      ) : null}
      <Card>
        <AppText size={12} muted>TRB Awards are independent certifications issued by The Record Base. TRB Awards are not affiliated with RIAA, Spotify, Apple Music, YouTube, Billboard, or any other third-party platform.</AppText>
      </Card>
    </Screen>
  );
}

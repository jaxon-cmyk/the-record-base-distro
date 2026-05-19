import { View } from 'react-native';
import { AppText } from './AppText';
import { colors } from '@/theme/colors';

export function StatusPill({ status }: { status?: string }) {
  const normalized = (status || 'draft').replace(/_/g, ' ');
  const tone = status?.includes('reject') || status?.includes('flag') ? colors.danger : status?.includes('approved') || status?.includes('live') ? colors.success : colors.warning;

  return (
    <View style={{ alignSelf: 'flex-start', borderColor: tone, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: `${tone}22` }}>
      <AppText size={12} weight="700" style={{ color: tone, textTransform: 'capitalize' }}>
        {normalized}
      </AppText>
    </View>
  );
}

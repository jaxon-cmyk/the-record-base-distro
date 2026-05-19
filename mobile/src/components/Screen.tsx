import { ScrollView, RefreshControl, type ScrollViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/theme/colors';

type Props = ScrollViewProps & {
  refreshing?: boolean;
  onRefresh?: () => void;
};

export function Screen({ children, refreshing, onRefresh, contentContainerStyle, ...props }: Props) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        {...props}
        refreshControl={onRefresh ? <RefreshControl tintColor={colors.primary} refreshing={Boolean(refreshing)} onRefresh={onRefresh} /> : undefined}
        contentContainerStyle={[{ padding: 20, paddingBottom: 120, gap: 16 }, contentContainerStyle]}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

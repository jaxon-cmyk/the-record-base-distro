import { View, type ViewProps } from 'react-native';
import { colors } from '@/theme/colors';

export function Card({ style, ...props }: ViewProps) {
  return (
    <View
      {...props}
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 8,
          padding: 16,
        },
        style,
      ]}
    />
  );
}

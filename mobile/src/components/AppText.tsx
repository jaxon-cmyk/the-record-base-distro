import { Text, type TextProps } from 'react-native';
import { colors } from '@/theme/colors';

type Props = TextProps & {
  muted?: boolean;
  size?: number;
  weight?: '400' | '500' | '600' | '700' | '800';
};

export function AppText({ muted, size = 15, weight = '400', style, ...props }: Props) {
  return (
    <Text
      {...props}
      style={[
        { color: muted ? colors.muted : colors.text, fontSize: size, fontWeight: weight, lineHeight: Math.round(size * 1.45) },
        style,
      ]}
    />
  );
}

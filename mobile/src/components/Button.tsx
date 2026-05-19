import { Pressable, type PressableProps } from 'react-native';
import { AppText } from './AppText';
import { colors } from '@/theme/colors';

type Props = PressableProps & {
  title: string;
  variant?: 'primary' | 'secondary' | 'ghost';
};

export function Button({ title, variant = 'primary', disabled, style, ...props }: Props) {
  const backgroundColor = variant === 'primary' ? colors.primary : variant === 'secondary' ? colors.elevated : 'transparent';
  const borderColor = variant === 'ghost' ? colors.border : backgroundColor;

  return (
    <Pressable
      {...props}
      disabled={disabled}
      style={({ pressed }) => [
        {
          minHeight: 46,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 8,
          borderWidth: 1,
          borderColor,
          backgroundColor,
          opacity: disabled ? 0.5 : pressed ? 0.82 : 1,
          paddingHorizontal: 16,
        },
        typeof style === 'function' ? style({ pressed }) : style,
      ]}
    >
      <AppText weight="700" style={{ color: variant === 'primary' ? '#FFFFFF' : colors.text }}>
        {title}
      </AppText>
    </Pressable>
  );
}

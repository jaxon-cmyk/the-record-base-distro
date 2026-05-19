import { View } from 'react-native';
import { AppText } from './AppText';
import { Button } from './Button';

type Props = {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, body, actionLabel, onAction }: Props) {
  return (
    <View style={{ alignItems: 'flex-start', gap: 12, paddingVertical: 12 }}>
      <AppText size={18} weight="700">{title}</AppText>
      <AppText muted>{body}</AppText>
      {actionLabel && onAction ? <Button title={actionLabel} variant="secondary" onPress={onAction} /> : null}
    </View>
  );
}

import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { openRecordBase } from '@/lib/links';

export default function ContentIdScreen() {
  return (
    <Screen>
      <AppText size={30} weight="800">Content ID</AppText>
      <AppText muted>Monitor claims, matched releases, SourceAudio delivery, and anything that needs action.</AppText>
      <Card style={{ gap: 12 }}>
        <AppText size={18} weight="800">Mobile view coming online</AppText>
        <AppText muted>The native screen is reserved for Content ID cases and review actions. Open the full dashboard for live operations.</AppText>
        <Button title="Open Content ID" onPress={() => openRecordBase('/content-id')} />
      </Card>
    </Screen>
  );
}

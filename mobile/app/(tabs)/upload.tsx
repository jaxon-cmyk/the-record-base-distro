import { View } from 'react-native';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { openRecordBase } from '@/lib/links';
import { colors } from '@/theme/colors';

const steps = ['Release details', 'Artists and contributors', 'Tracks and ISRCs', 'Artwork', 'Rights confirmation', 'Review and submit'];

export default function UploadScreen() {
  return (
    <Screen>
      <AppText size={30} weight="800">Upload</AppText>
      <AppText muted>Create and finish releases while you are on the go. Native upload forms are staged here; the full web uploader is one tap away.</AppText>
      <Card style={{ gap: 14, borderColor: colors.primary }}>
        <AppText size={18} weight="800">Continue in The Record Base</AppText>
        <AppText muted>Use the full upload workflow for production submissions until mobile file upload endpoints are finalized.</AppText>
        <Button title="Open Upload" onPress={() => openRecordBase('/upload')} />
      </Card>
      <Card style={{ gap: 12 }}>
        <AppText size={18} weight="800">Mobile upload flow</AppText>
        {steps.map((step, index) => (
          <View key={step} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <AppText size={12} weight="800">{index + 1}</AppText>
            </View>
            <AppText>{step}</AppText>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

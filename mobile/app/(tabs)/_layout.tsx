import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/theme/colors';

const iconMap = {
  dashboard: 'grid-outline',
  music: 'musical-notes-outline',
  upload: 'cloud-upload-outline',
  contentid: 'finger-print-outline',
  bank: 'wallet-outline',
  awards: 'ribbon-outline',
  support: 'chatbubbles-outline',
} as const;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 82 },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
        tabBarIcon: ({ color, size }) => {
          const name = iconMap[route.name as keyof typeof iconMap] || 'ellipse-outline';
          return <Ionicons name={name} color={color} size={size} />;
        },
      })}
    >
      <Tabs.Screen name="dashboard" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="music" options={{ title: 'Music' }} />
      <Tabs.Screen name="upload" options={{ title: 'Upload' }} />
      <Tabs.Screen name="contentid" options={{ title: 'Content ID' }} />
      <Tabs.Screen name="bank" options={{ title: 'Bank' }} />
      <Tabs.Screen name="awards" options={{ title: 'Awards' }} />
      <Tabs.Screen name="support" options={{ title: 'Support' }} />
    </Tabs>
  );
}

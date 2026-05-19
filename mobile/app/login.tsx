import { useState } from 'react';
import { KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { login } from '@/api/auth';
import { colors } from '@/theme/colors';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password);
      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Mobile login is ready, but the backend may still need bearer-token auth enabled.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', padding: 22 }}>
      <View style={{ gap: 22 }}>
        <View>
          <AppText size={34} weight="800">The Record Base</AppText>
          <AppText muted style={{ marginTop: 8 }}>On-the-go upload hub for your music, releases, royalties, and support.</AppText>
        </View>
        <Card style={{ gap: 14 }}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="Email"
            placeholderTextColor={colors.faint}
            style={{ color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: 14 }}
          />
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Password"
            placeholderTextColor={colors.faint}
            style={{ color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: 14 }}
          />
          {error ? <AppText size={13} style={{ color: colors.warning }}>{error}</AppText> : null}
          <Button title={loading ? 'Signing in...' : 'Sign In'} disabled={loading || !email || !password} onPress={submit} />
          <Button title="Create account on The Record Base" variant="ghost" onPress={() => router.push('/dashboard')} />
        </Card>
      </View>
    </KeyboardAvoidingView>
  );
}

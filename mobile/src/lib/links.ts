import * as Linking from 'expo-linking';

const PUBLIC_BASE_URL = 'https://therecordbase.com';

export function openRecordBase(path: string) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return Linking.openURL(`${PUBLIC_BASE_URL}${normalizedPath}`);
}

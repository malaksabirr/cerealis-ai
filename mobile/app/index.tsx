import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { hasSeenOnboarding } from '@/storage/preferences';
import { colors } from '@/theme';

/** Aiguillage au démarrage : présentation au premier lancement, puis les onglets. */
export default function Entry() {
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    hasSeenOnboarding().then(setSeen);
  }, []);

  if (seen === null) return <View style={{ flex: 1, backgroundColor: colors.heroDeep }} />;
  return <Redirect href={seen ? '/(tabs)' : '/onboarding'} />;
}

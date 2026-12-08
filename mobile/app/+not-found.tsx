import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, EmptyState } from '@/components/ui';
import { colors, spacing } from '@/theme';

export default function NotFound() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, padding: spacing.xl, justifyContent: 'center', alignItems: 'center' }}>
      <EmptyState icon="compass" title="Page introuvable" message="Ce lien ne correspond à aucun écran de CEREALIS Mobile." />
      <Button label="Retour à l'accueil" icon="home" onPress={() => router.replace('/(tabs)')} />
    </View>
  );
}

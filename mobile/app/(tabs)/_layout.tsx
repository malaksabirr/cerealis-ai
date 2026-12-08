import Feather from '@expo/vector-icons/Feather';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { colors, fonts } from '@/theme';

type IconName = ComponentProps<typeof Feather>['name'];

const icon =
  (name: IconName) =>
  ({ color, size }: { color: ColorValue; size: number }) => <Feather name={name} size={size - 2} color={typeof color === 'string' ? color : undefined} />;

/** Barre inférieure (cahier des charges §6) : Accueil, Carte, Prévision, Monitoring, À propos. */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarStyle: { backgroundColor: colors.bgElevated, borderTopColor: colors.border },
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 11 },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Accueil', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="carte" options={{ title: 'Carte', tabBarIcon: icon('map') }} />
      <Tabs.Screen name="prevision" options={{ title: 'Prévision', tabBarIcon: icon('trending-up') }} />
      <Tabs.Screen name="monitoring" options={{ title: 'Monitoring', tabBarIcon: icon('activity') }} />
      <Tabs.Screen name="profil" options={{ title: 'À propos', tabBarIcon: icon('info') }} />
    </Tabs>
  );
}

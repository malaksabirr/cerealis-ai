import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CampaignProvider } from '@/features/campaign/CampaignContext';
import { bindAppFocus, createQueryClient } from '@/hooks/queryClient';
import { colors } from '@/theme';

// À l'échelle du module (documentation expo-splash-screen SDK 58) : garde le splash natif
// jusqu'au chargement des polices.
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 350, fade: true });

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  useEffect(() => bindAppFocus(), []);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, []);
  useEffect(() => {
    // En cas d'échec de chargement des polices, on continue avec la police système.
    if (fontsLoaded || fontError) SplashScreen.hide();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <CampaignProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
          <Stack.Screen
            name="unite/[unitId]"
            options={{ headerShown: true, title: 'Unité territoriale', headerBackTitle: 'Retour', headerTintColor: colors.primary, headerStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}
          />
          <Stack.Screen name="+not-found" options={{ headerShown: true, title: 'Page introuvable' }} />
        </Stack>
        </CampaignProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

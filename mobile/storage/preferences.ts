/**
 * Préférences locales de l'appareil (AsyncStorage). Aucune donnée personnelle, aucun secret.
 * Le cache hors ligne des réponses de l'API (lot 3) vivra aussi dans `storage/`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEYS = {
  onboardingDone: 'cerealis:onboarding-done:v1',
} as const;

export async function hasSeenOnboarding(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEYS.onboardingDone)) === '1';
  } catch {
    return false; // stockage indisponible : on remontre simplement la présentation
  }
}

export async function setOnboardingDone(done: boolean): Promise<void> {
  try {
    if (done) await AsyncStorage.setItem(KEYS.onboardingDone, '1');
    else await AsyncStorage.removeItem(KEYS.onboardingDone);
  } catch {
    /* non bloquant */
  }
}

import { Platform, type ViewStyle } from 'react-native';

export { colors, palette } from './colors';
export { fonts, type, type TypeVariant } from './typography';

/** Grille de 4 px. */
export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

/** Rayons du web : carte 18 px, contrôle 12 px. */
export const radius = { sm: 8, control: 12, card: 18, sheet: 24, pill: 999 } as const;

/** Ombre douce des cartes (équivalent clair de --shadow-card). */
export const shadow: { card: ViewStyle } = {
  card: Platform.select<ViewStyle>({
    ios: { shadowColor: '#0B2019', shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
    default: { elevation: 2 },
  }),
};

/** Taille minimale des zones tactiles (Apple HIG / Material : 44–48 pt). */
export const HIT = 44;

/**
 * Palette CEREALIS Mobile.
 *
 * Cahier des charges §4 : vert forêt profond (principal), sauge, fonds crème, touches dorées.
 * Les teintes de marque reprennent les jetons du front web (frontend/src/index.css) ; les fonds
 * crème et les variantes « texte » plus sombres sont propres au mobile, pour tenir un contraste
 * WCAG AA (≥ 4,5:1) sur fond clair. Contrastes mesurés sur `bg` (#F5F0E4) en commentaire.
 */
export const palette = {
  // Forêt (web : forest-950, surface-3/4, favicon #0B1A16)
  forest950: '#071D18',
  forest900: '#0B1A16',
  forest800: '#0E2A22',
  forest700: '#14251F',
  forest600: '#182C26',
  // Verts (web : emerald-700 / -400 ; green700 = variante texte du mobile)
  green700: '#11663C', // 6,2:1
  green600: '#178B51', // 3,8:1 : aplats et graphiques seulement
  green400: '#39E879', // sur fond forêt uniquement
  // Sauge (web : fg-muted / fg-subtle)
  sage300: '#C9D5CE',
  sage400: '#9DB0A6',
  sage600: '#6C7F76',
  // Blé / or (web : wheat-400 / -600 ; gold700 = variante texte du mobile)
  wheat200: '#F3D27A',
  wheat400: '#E9BC4D',
  wheat600: '#B98A22',
  gold700: '#8A6514', // 4,7:1
  // Crème (mobile)
  cream50: '#FFFDF7',
  cream100: '#F5F0E4',
  cream200: '#ECE4D2',
  cream300: '#DED3BC',
  // Signaux (variantes texte foncées ; web : alert-400, amber-400, sky-400)
  red700: '#B42318', // 5,8:1
  red400: '#F15B5B',
  amber700: '#A15C07', // 4,6:1
  amber400: '#F0A03C',
  sky700: '#1F6FA8', // 4,7:1
  sky400: '#48A6E8',
  white: '#FFFFFF',
} as const;

export const colors = {
  bg: palette.cream100,
  bgElevated: palette.cream50,
  bgSunken: palette.cream200,
  card: palette.cream50,
  border: 'rgba(11, 32, 25, 0.10)',
  borderStrong: 'rgba(11, 32, 25, 0.18)',

  text: '#0B2019', // 14,9:1
  textMuted: '#4E6259', // 5,7:1
  textSubtle: palette.sage600, // 3,7:1 : texte ≥ 18 px ou non essentiel
  textOnDark: palette.cream100,
  textOnDarkMuted: palette.sage400,

  primary: palette.green700,
  primaryPressed: '#0C4F2E',
  onPrimary: palette.cream50,
  accent: palette.gold700,
  accentSoft: 'rgba(233, 188, 77, 0.18)',
  sageSoft: 'rgba(157, 176, 166, 0.22)',

  hero: palette.forest800,
  heroDeep: palette.forest950,

  success: palette.green700,
  successSoft: 'rgba(23, 139, 81, 0.12)',
  warning: palette.amber700,
  warningSoft: 'rgba(240, 160, 60, 0.16)',
  danger: palette.red700,
  dangerSoft: 'rgba(241, 91, 91, 0.12)',
  info: palette.sky700,
  infoSoft: 'rgba(72, 166, 232, 0.14)',

  /** Modèles : le champion (moyenne historique) est le seul modèle officiel. */
  champion: palette.green700,
  championSoft: 'rgba(23, 139, 81, 0.12)',
  challenger: palette.gold700,
  challengerSoft: 'rgba(233, 188, 77, 0.20)',

  /** Observé vs prévu (cahier des charges §5, écran 4). */
  observed: palette.forest800,
  forecast: palette.wheat600,

  tabInactive: '#5F7268',
  skeleton: 'rgba(11, 32, 25, 0.07)',
} as const;

export type ColorName = keyof typeof colors;

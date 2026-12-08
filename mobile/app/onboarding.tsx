import Feather from '@expo/vector-icons/Feather';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  AccessibilityInfo,
  Animated,
  FlatList,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { WheatSheaf } from '@/components/brand/WheatSheaf';
import { AppText, Button } from '@/components/ui';
import { setOnboardingDone } from '@/storage/preferences';
import { palette, radius, spacing } from '@/theme';

type Slide = { key: string; icon: ComponentProps<typeof Feather>['name']; title: string; text: string };

/** Présentation de la mission (README, CADRAGE.md). Aucun chiffre : ils viennent de l'API. */
const SLIDES: Slide[] = [
  {
    key: 'anticipate',
    icon: 'trending-up',
    title: 'Anticiper',
    text: 'Prévoir le rendement céréalier, en quintaux par hectare, pour chaque unité territoriale harmonisée du Maroc, à partir de données officielles réelles.',
  },
  {
    key: 'understand',
    icon: 'cloud-drizzle',
    title: 'Comprendre',
    text: "Lire la météo de la campagne face à la climatologie et l'explication de chaque prévision. Le modèle officiel est la moyenne historique ; la forêt contrainte reste un challenger.",
  },
  {
    key: 'act',
    icon: 'activity',
    title: 'Agir',
    text: 'Surveiller la dérive des données, comparer les unités et retrouver les dernières informations consultées, même sans connexion.',
  },
];

export default function Onboarding() {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const list = useRef<FlatList<Slide>>(null);
  const intro = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) intro.setValue(1);
      else Animated.timing(intro, { toValue: 1, duration: 650, useNativeDriver: true }).start();
    });
  }, [intro]);

  const finish = async () => {
    await setOnboardingDone(true);
    router.replace('/(tabs)');
  };

  const next = () => {
    if (index < SLIDES.length - 1) list.current?.scrollToIndex({ index: index + 1, animated: true });
    else finish();
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index) setIndex(i);
  };

  const translateY = intro.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
  const last = index === SLIDES.length - 1;

  return (
    <LinearGradient colors={[palette.forest950, palette.forest800, '#123A2D']} locations={[0, 0.6, 1]} style={styles.fill}>
      <StatusBar style="light" />
      <SafeAreaView style={styles.fill}>
        <View style={styles.topBar}>
          <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel="Passer la présentation" hitSlop={12} style={styles.skip}>
            <AppText variant="smallStrong" tone="onDarkMuted">
              Passer
            </AppText>
          </Pressable>
        </View>

        <Animated.View style={[styles.brand, { opacity: intro, transform: [{ translateY }] }]}>
          <WheatSheaf size={112} />
          <AppText variant="hero" tone="onDark" accessibilityRole="header" style={styles.center}>
            CEREALIS AI
          </AppText>
          <AppText variant="bodyStrong" style={[styles.center, { color: palette.wheat400 }]}>
            Anticipate. Understand. Act.
          </AppText>
          <AppText variant="small" tone="onDarkMuted" style={[styles.center, styles.mission]}>
            Prévision du rendement céréalier par unité territoriale harmonisée au Maroc.
          </AppText>
        </Animated.View>

        <FlatList
          ref={list}
          data={SLIDES}
          keyExtractor={(s) => s.key}
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          style={styles.pager}
          renderItem={({ item }) => (
            <View style={[styles.slide, { width }]} accessible accessibilityLabel={`${item.title}. ${item.text}`}>
              <View style={styles.slideCard}>
                <View style={styles.slideIcon}>
                  <Feather name={item.icon} size={22} color={palette.wheat400} />
                </View>
                <AppText variant="title" tone="onDark">
                  {item.title}
                </AppText>
                <AppText variant="body" tone="onDarkMuted">
                  {item.text}
                </AppText>
              </View>
            </View>
          )}
        />

        <View style={styles.footer}>
          <View style={styles.dots} accessibilityRole="adjustable" accessibilityLabel={`Étape ${index + 1} sur ${SLIDES.length}`}>
            {SLIDES.map((s, i) => (
              <View key={s.key} style={[styles.dot, i === index && styles.dotActive]} />
            ))}
          </View>
          <Button variant="onDark" label={last ? 'Commencer' : 'Suivant'} icon={last ? 'check' : 'arrow-right'} onPress={next} fullWidth />
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topBar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  skip: { paddingVertical: spacing.sm, paddingHorizontal: spacing.xs },
  brand: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xxl, paddingTop: spacing.md },
  center: { textAlign: 'center' },
  mission: { maxWidth: 300, marginTop: spacing.xs },
  pager: { flexGrow: 0, marginTop: spacing.xxl },
  slide: { paddingHorizontal: spacing.xl },
  slideCard: {
    gap: spacing.sm,
    padding: spacing.xl,
    borderRadius: radius.card,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(233,188,77,0.28)',
    minHeight: 190,
  },
  slideIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(233,188,77,0.12)',
    marginBottom: spacing.xs,
  },
  footer: { marginTop: 'auto', paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.lg },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(245,240,228,0.28)' },
  dotActive: { width: 22, backgroundColor: palette.wheat400 },
});


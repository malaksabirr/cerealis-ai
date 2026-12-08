import Feather from '@expo/vector-icons/Feather';
import { useEffect, useRef, type ComponentProps } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View, type DimensionValue } from 'react-native';

import { describeError } from '@/services/errors';
import { colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';

/** Bloc de chargement (pulsation désactivée si « Réduire les animations » est actif). */
export function Skeleton({ width = '100%', height = 16, rounded = radius.sm }: { width?: DimensionValue; height?: number; rounded?: number }) {
  const opacity = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0.6, duration: 700, useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [opacity]);
  return <Animated.View style={{ width, height, borderRadius: rounded, backgroundColor: colors.skeleton, opacity }} />;
}

export function LoadingState({ label = 'Chargement…', lines = 3 }: { label?: string; lines?: number }) {
  return (
    <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel={label}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? '60%' : '100%'} />
      ))}
    </View>
  );
}

type IconName = ComponentProps<typeof Feather>['name'];

function StateFrame({ icon, iconColor, iconBg, title, message, hint, children }: {
  icon: IconName; iconColor: string; iconBg: string; title: string; message?: string | null; hint?: string | null; children?: React.ReactNode;
}) {
  return (
    <View style={styles.frame} accessible accessibilityLiveRegion="polite">
      <View style={[styles.icon, { backgroundColor: iconBg }]}>
        <Feather name={icon} size={22} color={iconColor} />
      </View>
      <AppText variant="heading" style={styles.center}>
        {title}
      </AppText>
      {message ? (
        <AppText variant="small" tone="muted" style={styles.center}>
          {message}
        </AppText>
      ) : null}
      {hint ? (
        <AppText variant="caption" tone="subtle" style={styles.center}>
          {hint}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

/** Erreur d'API traduite (401, 403, 503, réseau…), avec bouton « Réessayer » si pertinent. */
export function ErrorState({ error, onRetry, retrying }: { error: unknown; onRetry?: () => void; retrying?: boolean }) {
  const d = describeError(error);
  return (
    <StateFrame icon="alert-triangle" iconColor={colors.danger} iconBg={colors.dangerSoft} title={d.title} message={d.message} hint={d.hint}>
      {onRetry && d.retryable ? <Button label="Réessayer" icon="refresh-cw" variant="secondary" onPress={onRetry} loading={retrying} /> : null}
    </StateFrame>
  );
}

/** Absence de donnée assumée : on l'explique, on n'invente rien. */
export function EmptyState({ icon = 'inbox', title, message }: { icon?: IconName; title: string; message?: string }) {
  return <StateFrame icon={icon} iconColor={colors.textMuted} iconBg={colors.sageSoft} title={title} message={message} />;
}

const styles = StyleSheet.create({
  loading: { gap: spacing.sm, paddingVertical: spacing.sm },
  frame: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl, paddingHorizontal: spacing.md },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  center: { textAlign: 'center' },
});

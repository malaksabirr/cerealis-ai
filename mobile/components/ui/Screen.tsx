import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme';
import { AppText } from './AppText';

export interface ScreenProps {
  title: string;
  subtitle?: string;
  /** Élément affiché à droite du titre (badge, bouton…). */
  right?: ReactNode;
  children: ReactNode;
  /** Tirer pour actualiser. */
  onRefresh?: () => void;
  refreshing?: boolean;
}

/** Gabarit d'écran d'onglet : grand titre, défilement, tirer pour actualiser. */
export function Screen({ title, subtitle, right, children, onRefresh, refreshing = false }: ScreenProps) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined
        }
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <AppText variant="display" accessibilityRole="header">
              {title}
            </AppText>
            {subtitle ? (
              <AppText variant="small" tone="muted">
                {subtitle}
              </AppText>
            ) : null}
          </View>
          {right}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, paddingTop: spacing.sm },
  headerText: { flex: 1, gap: spacing.xs },
});

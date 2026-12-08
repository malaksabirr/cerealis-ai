import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { colors, HIT, radius, spacing } from '@/theme';
import { AppText } from './AppText';

export interface ChipOption<T extends string | number> { value: T; label: string }

/** Choix exclusif horizontal (campagne, coupure, culture, vue). */
export function Chips<T extends string | number>({ options, value, onChange, label }: {
  options: ChipOption<T>[]; value: T | undefined; onChange: (v: T) => void; label: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}
              accessibilityLabel={`${label} : ${o.label}`} style={[styles.chip, on && styles.on]}>
              <AppText variant="smallStrong" style={{ color: on ? colors.onPrimary : colors.textMuted }}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm },
  chip: { minHeight: HIT - 8, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  on: { backgroundColor: colors.primary, borderColor: colors.primary },
});

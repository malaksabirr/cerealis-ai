import Feather from '@expo/vector-icons/Feather';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { colors, fonts, HIT, radius, spacing } from '@/theme';
import { normalize } from '@/utils/scale';
import { AppText } from './AppText';

export interface PickerOption { value: string; label: string; detail?: string; disabled?: boolean }

/** Liste déroulante plein écran avec recherche. */
export function Picker({ label, options, value, onChange, placeholder = 'Choisir…' }: {
  label: string; options: PickerOption[]; value: string | null; onChange: (v: string) => void; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = normalize(query);
    return q ? options.filter((o) => normalize(`${o.label} ${o.detail ?? ''}`).includes(q)) : options;
  }, [options, query]);
  const close = () => { setOpen(false); setQuery(''); };

  return (
    <View style={styles.field}>
      <AppText variant="overline" tone="subtle">{label}</AppText>
      <Pressable onPress={() => setOpen(true)} style={styles.control} accessibilityRole="button" accessibilityLabel={`${label} : ${selected?.label ?? placeholder}`}>
        <AppText variant="bodyStrong" tone={selected ? 'default' : 'subtle'} style={styles.flex} numberOfLines={1}>
          {selected?.label ?? placeholder}
        </AppText>
        <Feather name="chevron-down" size={18} color={colors.textMuted} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={close} presentationStyle="pageSheet">
        <SafeAreaProvider>
          <SafeAreaView style={styles.modal}>
            <View style={styles.header}>
              <AppText variant="title" style={styles.flex}>{label}</AppText>
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={12}>
                <Feather name="x" size={24} color={colors.text} />
              </Pressable>
            </View>
            <TextInput value={query} onChangeText={setQuery} placeholder="Rechercher" placeholderTextColor={colors.textSubtle}
              style={styles.search} autoCorrect={false} accessibilityLabel="Rechercher" />
            <FlatList
              data={filtered}
              keyExtractor={(o) => o.value}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<AppText variant="small" tone="muted" style={styles.empty}>Aucun résultat.</AppText>}
              renderItem={({ item }) => (
                <Pressable disabled={item.disabled} onPress={() => { onChange(item.value); close(); }} style={[styles.item, item.disabled && styles.disabled]}
                  accessibilityRole="button" accessibilityState={{ selected: item.value === value, disabled: !!item.disabled }}>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">{item.label}</AppText>
                    {item.detail ? <AppText variant="caption" tone="muted">{item.detail}</AppText> : null}
                  </View>
                  {item.value === value ? <Feather name="check" size={18} color={colors.primary} /> : null}
                </Pressable>
              )}
            />
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  flex: { flex: 1 },
  control: { minHeight: HIT + 4, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.control, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card },
  modal: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.lg, gap: spacing.md },
  search: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, minHeight: HIT, paddingHorizontal: spacing.md, borderRadius: radius.control, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, fontFamily: fonts.body, fontSize: 15, color: colors.text },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: HIT + 8, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  disabled: { opacity: 0.45 },
  empty: { padding: spacing.lg, textAlign: 'center' },
});

import React, { useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useGameStore } from '../store/gameStore';
import { DAILY_GOALS, MAX_DAILY_GOAL, isDailyGoal } from '../utils/game';
import { fonts, radius, spacing, useColors } from '../utils/theme';

/** The daily goal: four set choices, or any number the learner types. */
export default function DailyGoalSetting() {
  const colors = useColors();
  const dailyGoal = useGameStore(state => state.loaded ? state.dailyGoal : null);
  const setDailyGoal = useGameStore(state => state.setDailyGoal);
  // Null while the box for typing a goal is closed.
  const [typed, setTyped] = useState<string | null>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  const custom = dailyGoal !== null && !DAILY_GOALS.includes(dailyGoal);
  const typedGoal = Number(typed);
  const valid = isDailyGoal(typedGoal);
  const close = () => setTyped(null);
  const save = () => {
    if (!valid) return;
    void setDailyGoal(typedGoal);
    close();
  };

  const choice = (label: string, selected: boolean, accessibilityLabel: string, onPress: () => void) => (
    <TouchableOpacity
      key={accessibilityLabel}
      style={[styles.option, { backgroundColor: selected ? colors.pillActiveBg : colors.pillBg }]}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: selected }}
    >
      <Text style={[styles.optionText, { color: selected ? colors.pillActiveText : colors.pillText }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.setting}>
      <View style={styles.label}>
        <Ionicons name="flag-outline" size={20} color={colors.textSecondary} />
        <Text style={[styles.labelText, { color: colors.textPrimary }]}>Daily Goal (answers)</Text>
      </View>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Daily Goal (answers)">
        {DAILY_GOALS.map(goal => choice(
          `${goal}`, goal === dailyGoal, `${goal} answers a day`, () => { void setDailyGoal(goal); },
        ))}
        {choice(
          custom ? `Custom: ${dailyGoal}` : 'Custom',
          custom,
          custom ? `Custom goal, ${dailyGoal} answers a day` : 'Custom goal',
          () => setTyped(custom ? `${dailyGoal}` : ''),
        )}
      </View>

      <Modal
        visible={typed !== null}
        transparent
        animationType="fade"
        onRequestClose={close}
        onShow={() => input.current?.focus()}
      >
        {/* Near the top, so the keyboard never covers it. */}
        <ScrollView
          style={styles.backdrop}
          contentContainerStyle={styles.backdropContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.box, { backgroundColor: colors.card }]} accessibilityViewIsModal>
            <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">Daily goal</Text>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              Answers a day, from 1 to {MAX_DAILY_GOAL}
            </Text>
            <TextInput
              ref={input}
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.textMuted }]}
              value={typed ?? ''}
              onChangeText={text => setTyped(text.replace(/[^0-9]/g, ''))}
              onSubmitEditing={save}
              keyboardType="number-pad"
              maxLength={`${MAX_DAILY_GOAL}`.length}
              selectTextOnFocus
              accessibilityLabel={`Answers a day, from 1 to ${MAX_DAILY_GOAL}`}
            />
            <View style={styles.buttons}>
              <TouchableOpacity style={styles.button} onPress={close} accessibilityRole="button">
                <Text style={[styles.buttonText, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, { backgroundColor: colors.primary, opacity: valid ? 1 : 0.4 }]}
                onPress={save}
                disabled={!valid}
                accessibilityRole="button"
                accessibilityState={{ disabled: !valid }}
              >
                <Text style={[styles.buttonText, styles.saveText]}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  setting: { padding: spacing.md, gap: spacing.sm },
  label: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  labelText: { flex: 1, fontSize: fonts.sizes.md, fontWeight: fonts.weights.medium },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: {
    flexGrow: 1,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  optionText: { fontSize: fonts.sizes.md, fontWeight: fonts.weights.semibold },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  backdropContent: { padding: spacing.lg, paddingTop: 96, alignItems: 'center' },
  box: { width: '100%', maxWidth: 360, padding: spacing.lg, borderRadius: radius.md },
  title: { fontSize: fonts.sizes.lg, fontWeight: fonts.weights.bold },
  hint: { fontSize: fonts.sizes.sm, marginTop: spacing.xs },
  input: {
    minHeight: 48,
    marginVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.sm,
    fontSize: fonts.sizes.lg,
  },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  button: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
  },
  buttonText: { fontSize: fonts.sizes.md, fontWeight: fonts.weights.semibold },
  saveText: { color: '#fff' },
});

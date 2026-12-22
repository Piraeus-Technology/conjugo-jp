import React from 'react';
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import ProgressBar from './ProgressBar';
import { useGameProgress } from '../hooks/useGameProgress';
import { RANKS, formatPoints } from '../utils/game';
import { fonts, radius, spacing, useColors } from '../utils/theme';

// The strip is one line on purpose, so large text is capped here. The Progress
// screen it opens shows the same numbers with no cap.
const MAX_TEXT_SCALE = 1.3;

/** Streak, today's goal, rank and points in one row. Opens the Progress screen. */
export default function GameStrip({ todayKey, unsavedCount, onPress }: {
  todayKey: string;
  /** Answers on this screen that are not saved yet, so the strip agrees with the score bar. */
  unsavedCount: number;
  onPress: () => void;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  // Borrow from the screen's 24-point gutters on narrow phones.
  const inset = Math.min(0, Math.max(-spacing.md, (width - 360) / 2));
  const { progress, dailyGoal, loadError } = useGameProgress(todayKey);
  const answers = (progress?.answersToday ?? 0) + unsavedCount;
  const goalMet = answers >= dailyGoal;
  const rank = progress && RANKS[progress.rankIndex];
  const text = { maxFontSizeMultiplier: MAX_TEXT_SCALE, numberOfLines: 1 } as const;

  return (
    <TouchableOpacity
      style={[styles.strip, { backgroundColor: colors.card, marginHorizontal: inset }]}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole="button"
      accessibilityLabel={progress && rank
        ? `${progress.streak} day streak. ${answers} of ${dailyGoal} answers today. Rank ${rank.meaning}, ${formatPoints(progress.points)} points`
        : loadError ? 'Could not load progress' : 'Progress'}
      accessibilityHint="Opens your progress"
    >
      {loadError ? (
        <Text {...text} style={[styles.value, { color: colors.textSecondary }]}>Could not load progress</Text>
      ) : (
        <View style={[styles.row, { opacity: progress ? 1 : 0 }]}>
          <Text {...text} style={[styles.value, { color: colors.textPrimary }]}>🔥 {progress?.streak ?? 0}</Text>
          <View style={styles.bar}>
            <ProgressBar fraction={answers / dailyGoal} color={goalMet ? colors.successText : colors.primaryText} />
          </View>
          <Text {...text} style={[styles.value, { color: goalMet ? colors.successText : colors.textSecondary }]}>
            {answers}/{dailyGoal}
          </Text>
          <Text {...text} adjustsFontSizeToFit style={[styles.value, styles.rank, { color: colors.primaryText }]}>
            {rank?.name} <Text {...text} style={{ color: colors.textSecondary }}>{formatPoints(progress?.points ?? 0)} pts</Text>
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  strip: {
    alignSelf: 'stretch',
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  // Give Yoga a zero basis so the percentage fill cannot reserve space ahead of the labels.
  bar: { flexBasis: 0, flexGrow: 1 },
  rank: { marginLeft: spacing.xs, flexShrink: 1 },
  value: { flexShrink: 0, fontSize: fonts.sizes.xs, fontWeight: fonts.weights.semibold },
});

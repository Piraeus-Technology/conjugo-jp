import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { readGameProgress } from '../hooks/useGameProgress';
import { useFlashcardSessionStore } from '../store/flashcardSessionStore';
import { useFlashcardStatsStore } from '../store/flashcardStatsStore';
import { useGameStore } from '../store/gameStore';
import { useMasteryStore } from '../store/masteryStore';
import { useQuizStore } from '../store/quizStore';
import { useSessionStore } from '../store/sessionStore';
import { parseAdjectiveKey } from '../utils/adjectives';
import { getTodayKey } from '../utils/dayKey';
import { RANKS } from '../utils/game';
import { pairLabel, parsePairKey } from '../utils/pairs';
import { fonts, radius, spacing, useColors } from '../utils/theme';

interface Moment {
  text: string;
  spoken: string;
}

const FADE_MS = 180;
export const BANNER_MS = 2200;

function masteredWord(key: string): string {
  const pair = parsePairKey(key);
  return pair ? pairLabel(pair).words : parseAdjectiveKey(key) ?? key;
}

/** Watch the stores and report a rank-up, the daily goal and a mastered word as they happen. */
function watchMoments(show: (moment: Moment) => void): () => void {
  let last: { day: string; answers: number } | null = null;

  const check = () => {
    const game = useGameStore.getState();
    const today = getTodayKey();
    const progress = readGameProgress(today);
    if (!progress || !game.loaded) return;

    const { rankIndex, answersToday } = progress;
    // Settled first: noting a rank or a goal updates the store, which calls
    // this again before the lines below have run.
    const before = last?.day === today ? last.answers : null;
    last = { day: today, answers: answersToday };

    if (rankIndex !== game.lastRank) {
      void game.noteRank(rankIndex);
      // No banner for the rank an existing learner starts on, or after a reset.
      if (game.lastRank !== null && rankIndex > game.lastRank) {
        const { name, meaning } = RANKS[rankIndex];
        show({ text: `🎉 Rank up: ${name} (${meaning})`, spoken: `Rank up: ${meaning}` });
      }
    }

    // Announce only a crossing observed within one day. A date change
    // establishes a new baseline, even when returning to a busy day.
    if (before !== null && before < game.dailyGoal && answersToday >= game.dailyGoal && game.goalShownDay !== today) {
      void game.noteGoalShown(today);
      show({ text: '🎯 Daily goal reached', spoken: 'Daily goal reached' });
    }
  };

  check();
  const unsubscribe = [
    useQuizStore.subscribe(check),
    useFlashcardStatsStore.subscribe(check),
    useSessionStore.subscribe(check),
    useFlashcardSessionStore.subscribe(check),
    useGameStore.subscribe(check),
    useMasteryStore.subscribe((state, previous) => {
      if (!state.lastMastered || state.lastMastered === previous.lastMastered) return;
      const word = masteredWord(state.lastMastered.key);
      show({ text: `★★★ ${word} mastered`, spoken: `${word} mastered` });
    }),
  ];
  return () => unsubscribe.forEach(stop => stop());
}

/** A short message over the header. It never takes touches, so practice is not interrupted. */
export default function GameBanner() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<Moment[]>([]);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [shown] = useState(() => new Animated.Value(0));
  const moment = queue[0];

  useEffect(() => watchMoments(next => setQueue(waiting => [...waiting, next])), []);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => { if (mounted) setReduceMotion(enabled); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!moment) return;
    if (Platform.OS === 'ios') {
      // Queued, so it does not cut off "Correct".
      AccessibilityInfo.announceForAccessibilityWithOptions(moment.spoken, { queue: true });
    } else {
      AccessibilityInfo.announceForAccessibility(moment.spoken);
    }
    shown.setValue(0);
    const animation = Animated.sequence([
      Animated.timing(shown, { toValue: 1, duration: FADE_MS, useNativeDriver: true }),
      Animated.delay(BANNER_MS - 2 * FADE_MS),
      Animated.timing(shown, { toValue: 0, duration: FADE_MS, useNativeDriver: true }),
    ]);
    animation.start();
    const timer = setTimeout(() => setQueue(waiting => waiting.slice(1)), BANNER_MS);
    return () => {
      animation.stop();
      clearTimeout(timer);
    };
  }, [moment, shown]);

  if (!moment) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.banner,
        {
          top: insets.top + spacing.xs,
          backgroundColor: colors.card,
          borderColor: colors.primaryText,
          opacity: shown,
          transform: [{
            translateY: reduceMotion ? 0 : shown.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }),
          }],
        },
      ]}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.4}
        style={[styles.text, { color: colors.textPrimary }]}
      >
        {moment.text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '90%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    zIndex: 1000,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  text: { fontSize: fonts.sizes.md, fontWeight: fonts.weights.bold, textAlign: 'center' },
});

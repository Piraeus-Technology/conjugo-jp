import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import GameBanner, { BANNER_MS } from '../components/GameBanner';
import GameStrip from '../components/GameStrip';
import ProgressScreen from '../screens/ProgressScreen';
import { __resetFlashcardSessionStoreForTests, useFlashcardSessionStore } from '../store/flashcardSessionStore';
import { __resetFlashcardStatsStoreForTests, useFlashcardStatsStore } from '../store/flashcardStatsStore';
import { __resetGameStoreForTests, useGameStore } from '../store/gameStore';
import { __resetMasteryStoreForTests, useMasteryStore } from '../store/masteryStore';
import { __resetQuizStoreForTests, useQuizStore } from '../store/quizStore';
import { __resetSessionStoreForTests, useSessionStore } from '../store/sessionStore';
import { getTodayKey } from '../utils/dayKey';

jest.mock(
  '@react-native-async-storage/async-storage',
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
  useNavigation: () => ({ addListener: () => jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const today = getTodayKey();

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  __resetQuizStoreForTests();
  __resetFlashcardStatsStoreForTests();
  __resetSessionStoreForTests();
  __resetFlashcardSessionStoreForTests();
  __resetGameStoreForTests();
  __resetMasteryStoreForTests();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Stores as they stand after `correct` right quiz answers, all today. */
function practiced(correct: number) {
  useQuizStore.setState({ totalQuestions: correct, totalCorrect: correct, loaded: true });
  useFlashcardStatsStore.setState({ loaded: true });
  useSessionStore.setState({ sessions: [{ day: today, total: correct, correct, streak: correct }], loaded: true });
  useFlashcardSessionStore.setState({ loaded: true });
}

const settle = () => act(async () => { await Promise.resolve(); });

describe('strip', () => {
  it('keeps Progress reachable when a learning record is unreadable', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await AsyncStorage.setItem('quiz_stats', '{broken');
    const open = jest.fn();
    const screen = render(<GameStrip todayKey={today} unsavedCount={0} onPress={open} />);
    fireEvent.press(await screen.findByText('Could not load progress'));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('shows streak, goal, rank and points, counts unsaved answers, and opens Progress', async () => {
    practiced(12);
    useGameStore.setState({ loaded: true });
    const open = jest.fn();
    const screen = render(<GameStrip todayKey={today} unsavedCount={1} onPress={open} />);
    await settle();
    expect(screen.getByText('🔥 1')).toBeTruthy();
    expect(screen.getByText('13/20')).toBeTruthy();
    expect(screen.getByText('飼い猫 120 pts')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', {
      name: '1 day streak. 13 of 20 answers today. Rank House cat, 120 points',
    }));
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('banner', () => {
  async function watch(correct: number, game: Partial<ReturnType<typeof useGameStore.getState>> = {}) {
    jest.useFakeTimers();
    practiced(correct);
    useGameStore.setState({ loaded: true, ...game });
    useMasteryStore.setState({ loaded: true });
    const screen = render(<GameBanner />);
    await settle();
    const text = () => screen.queryByText(/./, { includeHiddenElements: true })?.props.children ?? null;
    const next = () => act(() => { jest.advanceTimersByTime(BANNER_MS); });
    return { text, next, screen };
  }

  it('passes touches through and skips sliding with Reduce Motion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { screen } = await watch(19);
    act(() => practiced(20));
    const banner = screen.UNSAFE_getByType(Animated.View);
    expect(banner.props.pointerEvents).toBe('none');
    expect(StyleSheet.flatten(banner.props.style).transform).toEqual([{ translateY: 0 }]);
  });

  it('does not announce the rank an existing learner starts on, then announces the next one', async () => {
    const { text, next } = await watch(149);
    expect(text()).toBeNull();
    expect(useGameStore.getState().lastRank).toBe(4);
    useGameStore.setState({ goalShownDay: today });
    act(() => practiced(150));
    expect(text()).toBe('🎉 Rank up: 三毛猫 (Calico cat)');
    next();
    expect(text()).toBeNull();
  });

  it('announces the goal once a day, on the answer that reaches it', async () => {
    const { text, next } = await watch(19, { lastRank: 1 });
    expect(text()).toBeNull();
    act(() => practiced(20));
    expect(text()).toBe('🎯 Daily goal reached');
    next();
    act(() => practiced(21));
    expect(text()).toBeNull();
    // Raising the goal and reaching it again the same day stays quiet.
    act(() => useGameStore.setState({ dailyGoal: 30 }));
    act(() => practiced(29));
    act(() => practiced(30));
    expect(text()).toBe('🎉 Rank up: 黒猫 (Black cat)');
    next();
    expect(text()).toBeNull();
  });

  it('stays quiet when the app opens past the goal or the goal is lowered', async () => {
    const { text } = await watch(25, { lastRank: 1 });
    expect(text()).toBeNull();
    act(() => practiced(26));
    expect(text()).toBeNull();
    act(() => useGameStore.setState({ dailyGoal: 10 }));
    expect(text()).toBeNull();
    act(() => practiced(27));
    expect(text()).toBeNull();
  });

  it('does not announce a goal when returning to a previous day', async () => {
    const { text } = await watch(25);
    const now = Date.now();
    jest.setSystemTime(now + 86400000);
    act(() => useQuizStore.setState({ bestStreak: 26 }));
    jest.setSystemTime(now);
    act(() => useQuizStore.setState({ bestStreak: 27 }));
    expect(text()).toBeNull();
  });

  it('shows moments from one answer in turn and reads each one aloud', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => {});
    const { text, next } = await watch(29, { lastRank: 1, dailyGoal: 30 });
    act(() => {
      practiced(30);
    });
    const seen = [text()];
    next();
    seen.push(text());
    next();
    expect(seen).toEqual(['🎉 Rank up: 黒猫 (Black cat)', '🎯 Daily goal reached']);
    expect(text()).toBeNull();
    expect(announce.mock.calls.map(([words]) => words)).toEqual(['Rank up: Black cat', 'Daily goal reached']);
  });

  it('stays quiet when a word is mastered', async () => {
    const { text } = await watch(5, { lastRank: 0 });
    act(() => useMasteryStore.setState({ words: { 食べる: 2 } }));
    await act(async () => { await useMasteryStore.getState().recordMastery('食べる', 'verb:te', true); });
    expect(useMasteryStore.getState().words).toEqual({ 食べる: 3 });
    expect(text()).toBeNull();
  });

  it('follows a reset back down without a banner', async () => {
    const { text } = await watch(200, { lastRank: 5, goalShownDay: today });
    act(() => practiced(0));
    expect(useGameStore.getState().lastRank).toBe(0);
    expect(text()).toBeNull();
  });
});

describe('Progress screen', () => {
  it('shows rank, mastered counts per level, and forms with enough answers, weakest first', async () => {
    practiced(12);
    useGameStore.setState({ loaded: true });
    useMasteryStore.setState({
      loaded: true,
      words: { 食べる: 3, 飲む: 2, 'adj:高い': 3, 'pair:開く/開ける': 3 },
      forms: {
        'verb:te': { correct: 9, total: 10 },
        'adj:te': { correct: 5, total: 10 },
        'verb:nai': { correct: 1, total: 9 },
      },
    });
    const screen = render(<ProgressScreen />);
    await settle();
    expect(screen.getByLabelText('Points this week: 120')).toBeTruthy();
    expect(screen.getByLabelText('Points last week: 0')).toBeTruthy();
    expect(screen.getByLabelText('Rank House cat. 120 points. 180 points to Black cat')).toBeTruthy();
    expect(screen.getByLabelText('Verbs, N5: 1 of 134 mastered')).toBeTruthy();
    expect(screen.getByLabelText('Adjectives and だ/です, N5: 1 of 80 mastered')).toBeTruthy();
    expect(screen.getByLabelText('Transitive and intransitive pairs, All: 1 of 180 mastered')).toBeTruthy();
    expect(screen.getAllByLabelText(/percent$/).map(row => row.props.accessibilityLabel)).toEqual([
      'て形 Te-form, adjectives: 50 percent',
      'て形 Te-form, verbs: 90 percent',
    ]);
    expect(screen.getByLabelText('House cat, 100 points, your rank')).toBeTruthy();
  });

  it('offers a retry when saved data cannot be read, and recovers', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await AsyncStorage.setItem('quiz_stats', '{broken');
    const screen = render(<ProgressScreen />);
    await settle();
    const retry = await screen.findByRole('button', { name: 'Retry loading progress' });
    await AsyncStorage.removeItem('quiz_stats');
    await act(async () => fireEvent.press(retry));
    expect(await screen.findByLabelText('Rank Kitten. 0 points. 100 points to House cat')).toBeTruthy();
  });
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import { __resetGameStoreForTests, useGameStore } from '../store/gameStore';
import { __resetMasteryStoreForTests, useMasteryStore } from '../store/masteryStore';

jest.mock(
  '@react-native-async-storage/async-storage',
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const stored = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');
const failNextWrite = () => jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk full'));

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetGameStoreForTests();
  __resetMasteryStoreForTests();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('mastery store', () => {
  it('seeds stars from existing practice weights once, then keeps its own record', async () => {
    await AsyncStorage.setItem('spaced_rep_weights', JSON.stringify({
      version: 2, weights: { 食べる: 0.35, 飲む: 0.7, 行く: 1.5 }, lastPracticedAt: {},
    }));
    await useMasteryStore.getState().loadMastery();
    expect(useMasteryStore.getState().words).toEqual({ 食べる: 3, 飲む: 1 });

    await AsyncStorage.setItem('spaced_rep_weights', JSON.stringify({ version: 2, weights: { 行く: 0.2 }, lastPracticedAt: {} }));
    __resetMasteryStoreForTests();
    await useMasteryStore.getState().loadMastery();
    expect(useMasteryStore.getState().words).toEqual({ 食べる: 3, 飲む: 1 });
  });

  it('does not seed the stars back after a reset that left the weights behind', async () => {
    await AsyncStorage.setItem('spaced_rep_weights', JSON.stringify({ version: 2, weights: { 食べる: 0.2 }, lastPracticedAt: {} }));
    await useMasteryStore.getState().loadMastery();
    expect(await useMasteryStore.getState().resetMastery()).toBe(true);
    __resetMasteryStoreForTests();
    await useMasteryStore.getState().loadMastery();
    expect(useMasteryStore.getState()).toMatchObject({ words: {}, forms: {}, loaded: true });
  });

  it('reports a word each time it reaches three stars, and not while it stays there', async () => {
    const answer = (correct: boolean) => useMasteryStore.getState().recordMastery('食べる', 'verb:te', correct);
    await answer(true);
    await answer(true);
    expect(useMasteryStore.getState().lastMastered).toBeNull();
    await answer(true);
    const first = useMasteryStore.getState().lastMastered;
    expect(first).toEqual({ key: '食べる' });
    await answer(true);
    expect(useMasteryStore.getState().lastMastered).toBe(first);
    await answer(false);
    await answer(true);
    expect(useMasteryStore.getState().lastMastered).toEqual({ key: '食べる' });
    expect(useMasteryStore.getState().lastMastered).not.toBe(first);
    expect(await stored('mastery')).toMatchObject({ words: { 食べる: 3 }, forms: { 'verb:te': { correct: 5, total: 6 } } });
  });

  it('keeps answers given at the same moment', async () => {
    const { recordMastery } = useMasteryStore.getState();
    await Promise.all([recordMastery('食べる', 'verb:te', true), recordMastery('飲む', 'verb:te', true)]);
    expect(useMasteryStore.getState()).toMatchObject({
      words: { 食べる: 1, 飲む: 1 }, forms: { 'verb:te': { correct: 2, total: 2 } },
    });
  });

  it('leaves stars alone when a save or a reset fails', async () => {
    await useMasteryStore.getState().recordMastery('食べる', 'verb:te', true);
    failNextWrite();
    await useMasteryStore.getState().recordMastery('食べる', 'verb:te', true);
    expect(useMasteryStore.getState().words).toEqual({ 食べる: 1 });
    failNextWrite();
    expect(await useMasteryStore.getState().resetMastery()).toBe(false);
    expect(useMasteryStore.getState().words).toEqual({ 食べる: 1 });
  });

  it('never overwrites a record it could not read, and recovers through a reset', async () => {
    await AsyncStorage.setItem('mastery', '{broken');
    await useMasteryStore.getState().recordMastery('食べる', 'verb:te', true);
    expect(useMasteryStore.getState()).toMatchObject({ loaded: false, loadError: true });
    expect(await AsyncStorage.getItem('mastery')).toBe('{broken');
    expect(await useMasteryStore.getState().resetMastery()).toBe(true);
    expect(useMasteryStore.getState()).toMatchObject({ loaded: true, loadError: false });
  });
});

describe('game store', () => {
  it('saves the daily goal, puts it back if the save fails, and resets to 20', async () => {
    const { setDailyGoal, resetGame } = useGameStore.getState();
    await setDailyGoal(50);
    expect(await stored('game_state')).toMatchObject({ dailyGoal: 50 });
    failNextWrite();
    await setDailyGoal(10);
    expect(useGameStore.getState().dailyGoal).toBe(50);
    await resetGame();
    expect(useGameStore.getState()).toMatchObject({ dailyGoal: 20, lastRank: null, goalShownDay: null });
  });

  it('lets a learner replace a damaged goal record', async () => {
    await AsyncStorage.setItem('game_state', '{broken');
    await useGameStore.getState().loadGame();
    expect(useGameStore.getState()).toMatchObject({ loaded: true, dailyGoal: 20 });
    await useGameStore.getState().setDailyGoal(30);
    expect(await stored('game_state')).toMatchObject({ dailyGoal: 30 });
  });

  it('keeps a goal the learner typed', async () => {
    await AsyncStorage.setItem('game_state', JSON.stringify({ dailyGoal: 35 }));
    await useGameStore.getState().loadGame();
    expect(useGameStore.getState().dailyGoal).toBe(35);
  });

  it.each([0, 1000, 12.5, '50', null])('falls back to 20 for a stored goal of %p', async dailyGoal => {
    await AsyncStorage.setItem('game_state', JSON.stringify({ dailyGoal, lastRank: 99, goalShownDay: 3 }));
    await useGameStore.getState().loadGame();
    expect(useGameStore.getState()).toMatchObject({ dailyGoal: 20, lastRank: null, goalShownDay: null, loaded: true });
  });

  it('remembers an announcement for this run even when it cannot be saved', async () => {
    await useGameStore.getState().loadGame();
    failNextWrite();
    await useGameStore.getState().noteRank(4);
    expect(useGameStore.getState().lastRank).toBe(4);
  });
});

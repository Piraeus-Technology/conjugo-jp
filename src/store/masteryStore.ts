import { useSpacedRepStore } from './spacedRepStore';
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  EMPTY_MASTERY,
  MAX_STARS,
  applyMasteryResult,
  parseStoredMastery,
  seedStarsFromWeights,
  serializeMastery,
  type MasteryState,
} from '../utils/mastery';
import { safeSetItem } from '../utils/safeStorage';
import { parseStoredWeights } from '../utils/spacedRepetition';
import { createStoreQueue } from '../utils/storeQueue';

interface MasteryStore extends MasteryState {
  /** The latest word to reach three stars. A new object each time, so a repeat is noticed. */
  lastMastered: { key: string } | null;
  loaded: boolean;
  loadError: boolean;
  loadMastery: () => Promise<void>;
  recordMastery: (key: string, formKey: string | null, correct: boolean) => Promise<void>;
  resetMastery: () => Promise<boolean>;
}

const STORAGE_KEY = 'mastery';

const queue = createStoreQueue();

export const useMasteryStore = create<MasteryStore>((set, get) => ({
  ...EMPTY_MASTERY,
  lastMastered: null,
  loaded: false,
  loadError: false,

  loadMastery: async () => {
    if (get().loaded) return;
    set({ loadError: false });
    return queue.runLoad(async () => {
      if (get().loaded) return;
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored !== null) {
          set({ ...parseStoredMastery(stored), loaded: true, loadError: false });
          return;
        }
        // First run with stars: start from what the learner has already shown.
        const weights = await AsyncStorage.getItem('spaced_rep_weights');
        const seeded: MasteryState = {
          words: seedStarsFromWeights(parseStoredWeights(weights, Date.now()).weights),
          forms: {},
        };
        if (!(await safeSetItem(STORAGE_KEY, serializeMastery(seeded)))) {
          console.warn('Failed to persist seeded mastery');
        }
        set({ ...seeded, loaded: true, loadError: false });
      } catch (e) {
        console.warn('Failed to load mastery:', e);
        set({ loadError: true });
      }
    });
  },

  recordMastery: async (key, formKey, correct) => {
    if (!get().loaded) {
      await get().loadMastery();
    }
    if (!get().loaded) {
      console.warn('Skipping mastery persistence: store never loaded');
      return;
    }
    return queue.enqueue(async () => {
      const { words, forms } = get();
      const next = applyMasteryResult({ words, forms }, key, formKey, correct);
      if (!(await safeSetItem(STORAGE_KEY, serializeMastery(next)))) {
        console.warn('Failed to persist mastery');
        return;
      }
      const mastered = next.words[key] === MAX_STARS && words[key] !== MAX_STARS;
      set(mastered ? { ...next, lastMastered: { key } } : next);
    });
  },

  resetMastery: async (): Promise<boolean> => {
    let cleared = false;
    await queue.enqueue(async () => {
      // Written as empty rather than removed: if the practice weights survive a
      // partial reset, a missing key would seed the stars from them again.
      if (!(await safeSetItem(STORAGE_KEY, serializeMastery(EMPTY_MASTERY)))) {
        console.warn('Failed to reset mastery');
        return;
      }
      set({ ...EMPTY_MASTERY, lastMastered: null, loaded: true, loadError: false });
      cleared = true;
    });
    return cleared;
  },
}));

// Finish any first seed (including a retry) before this answer changes
// the weights. If mastery remains unreadable, still record the weight.
export async function recordPracticeResult(key: string, formKey: string | null, correct: boolean) {
  if (!useMasteryStore.getState().loaded) await useMasteryStore.getState().loadMastery();
  const mastery = useMasteryStore.getState();
  await Promise.all([
    useSpacedRepStore.getState().recordResult(key, correct),
    mastery.loaded && mastery.recordMastery(key, formKey, correct),
  ]);
}

export function __resetMasteryStoreForTests() {
  queue.reset();
  useMasteryStore.setState({ ...EMPTY_MASTERY, lastMastered: null, loaded: false, loadError: false });
}

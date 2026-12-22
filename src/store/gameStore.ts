import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DAILY_GOALS, DEFAULT_DAILY_GOAL, RANKS, type DailyGoal } from '../utils/game';
import { safeRemoveItem, safeSetItem } from '../utils/safeStorage';
import { isStoredCount } from '../utils/storedLearningData';
import { createStoreQueue } from '../utils/storeQueue';

interface GameSnapshot {
  dailyGoal: DailyGoal;
  /** The last rank the learner was told about. Null until the first check. */
  lastRank: number | null;
  /** The last day the goal banner was shown. */
  goalShownDay: string | null;
}

interface GameStore extends GameSnapshot {
  loaded: boolean;
  loadError: boolean;
  loadGame: () => Promise<void>;
  setDailyGoal: (goal: DailyGoal) => Promise<void>;
  noteRank: (rank: number) => Promise<void>;
  noteGoalShown: (day: string) => Promise<void>;
  resetGame: () => Promise<boolean>;
}

const STORAGE_KEY = 'game_state';
const defaults: GameSnapshot = { dailyGoal: DEFAULT_DAILY_GOAL, lastRank: null, goalShownDay: null };

const queue = createStoreQueue();

function parseStoredGame(stored: string): GameSnapshot {
  // Only preferences and announcement markers live here. Storage read
  // failures are handled separately so they never enable a write.
  let parsed;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return defaults;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaults;
  return {
    dailyGoal: DAILY_GOALS.includes(parsed.dailyGoal) ? parsed.dailyGoal : defaults.dailyGoal,
    lastRank: isStoredCount(parsed.lastRank) && parsed.lastRank < RANKS.length ? parsed.lastRank : null,
    goalShownDay: typeof parsed.goalShownDay === 'string' ? parsed.goalShownDay : null,
  };
}

export const useGameStore = create<GameStore>((set, get) => {
  const persist = () => {
    const { dailyGoal, lastRank, goalShownDay } = get();
    return safeSetItem(STORAGE_KEY, JSON.stringify({ dailyGoal, lastRank, goalShownDay }));
  };

  // What was announced counts at once, even if the save fails: repeating a
  // banner after a restart is better than repeating it after every answer.
  const note = async (change: Partial<GameSnapshot>) => {
    if (!get().loaded) return;
    set(change);
    await queue.enqueue(async () => { await persist(); });
  };

  return {
    ...defaults,
    loaded: false,
    loadError: false,

    loadGame: async () => {
      if (get().loaded) return;
      set({ loadError: false });
      return queue.runLoad(async () => {
        if (get().loaded) return;
        try {
          const stored = await AsyncStorage.getItem(STORAGE_KEY);
          set({ ...(stored === null ? defaults : parseStoredGame(stored)), loaded: true, loadError: false });
        } catch (e) {
          console.warn('Failed to load game state:', e);
          set({ loadError: true });
        }
      });
    },

    setDailyGoal: async (goal) => {
      if (!get().loaded) await get().loadGame();
      if (!get().loaded) {
        console.warn('Skipping daily goal change: store never loaded');
        return;
      }
      await queue.enqueue(async () => {
        const previous = get().dailyGoal;
        set({ dailyGoal: goal });
        if (!(await persist())) set({ dailyGoal: previous });
      });
    },

    noteRank: (rank) => note({ lastRank: rank }),
    noteGoalShown: (day) => note({ goalShownDay: day }),

    resetGame: async (): Promise<boolean> => {
      let cleared = false;
      await queue.enqueue(async () => {
        if (!(await safeRemoveItem(STORAGE_KEY))) {
          console.warn('Failed to reset game state');
          return;
        }
        set({ ...defaults, loaded: true, loadError: false });
        cleared = true;
      });
      return cleared;
    },
  };
});

export function __resetGameStoreForTests() {
  queue.reset();
  useGameStore.setState({ ...defaults, loaded: false, loadError: false });
}

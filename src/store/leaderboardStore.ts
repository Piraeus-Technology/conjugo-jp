import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readGameProgress } from '../hooks/useGameProgress';
import { isLeaderboardConfigured } from '../lib/firebaseConfig';
import { getTodayKey } from '../utils/dayKey';
import { weekStartKey } from '../utils/game';
import { SHORT_BOARD, boardPoints, boardPosition, type BoardRow } from '../utils/leaderboard';
import { isNickname, type Nickname } from '../utils/nickname';
import { safeSetItem } from '../utils/safeStorage';
import { createStoreQueue } from '../utils/storeQueue';

interface LeaderboardSnapshot {
  /** Null for a player who has not joined. */
  player: { uid: string; name: Nickname } | null;
  /** Weeks that may hold a row of this player's. Saved before a row is written, to retry cleanup after a lost response. */
  weeks: string[];
  resetting?: boolean;
  /** What the board last accepted. */
  sent: { week: string; points: number } | null;
}

export interface Board {
  loadedAt: number;
  expanded: boolean;
  confirmed: LeaderboardSnapshot['sent'];
  week: string;
  rows: BoardRow[];
  /** Null while the player has no points on the board. */
  position: number | null;
}

interface LeaderboardStore extends LeaderboardSnapshot {
  loaded: boolean;
  lostId: boolean;
  board: Board | null;
  boardError: boolean;
  scoreError: boolean;
  loadLeaderboard: () => Promise<void>;
  joinLeaderboard: (name: Nickname) => Promise<boolean>;
  leaveLeaderboard: () => Promise<boolean>;
  /** Bring the player's row up to date. Safe to call at any time. */
  syncScore: () => Promise<void>;
  prepareScoreReset: () => Promise<boolean>;
  refreshBoard: (force?: boolean, expand?: boolean) => Promise<void>;
}

const STORAGE_KEY = 'leaderboard';
// firestore.rules refuses an update within 20 seconds.
const MIN_WRITE_GAP_MS = 30000;
const notJoined: LeaderboardSnapshot = { player: null, weeks: [], sent: null, resetting: undefined };

const queue = createStoreQueue();
// Reset waits for local writes only. Earlier requests must not undo it when they return.
const storageQueue = createStoreQueue();
let resetVersion = 0;
let lastWriteAt = -Infinity;

// Loaded on first use, so Firebase never starts for a player who has not joined.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const loadApi = () => require('../lib/leaderboardApi') as typeof import('../lib/leaderboardApi');

function parseStoredLeaderboard(stored: string): LeaderboardSnapshot {
  let parsed;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return notJoined;
  }
  const { player, weeks, sent, resetting } = parsed ?? {};
  if (typeof player?.uid !== 'string' || !isNickname(player.name)) return notJoined;
  return {
    player: { uid: player.uid, name: player.name },
    resetting: resetting === true,
    weeks: Array.isArray(weeks) ? weeks.filter(week => typeof week === 'string') : [],
    sent: typeof sent?.week === 'string' && Number.isInteger(sent.points)
      ? { week: sent.week, points: sent.points }
      : null,
  };
}

export const useLeaderboardStore = create<LeaderboardStore>((set, get) => {
  const persist = async (change: Partial<LeaderboardSnapshot>): Promise<boolean> => {
    const { player, weeks, sent, resetting } = { ...get(), ...change };
    if (!(await safeSetItem(STORAGE_KEY, JSON.stringify({ player, weeks, sent, resetting })))) return false;
    set(change);
    return true;
  };

  const save = async (change: Partial<LeaderboardSnapshot>, version?: number) => {
    // Discard superseded changes without reporting a storage failure.
    let saved = true;
    await storageQueue.enqueue(async () => {
      if (version !== undefined && version !== resetVersion) return;
      saved = await persist(change);
    });
    return saved;
  };

  const verifyPlayer = async (api: ReturnType<typeof loadApi>): Promise<string> => {
    const { player } = get();
    const uid = await api.currentUid();
    if (player && uid === player.uid) return uid;
    if (player && get().player === player) {
      set({ ...notJoined, lostId: true, board: null, boardError: false, scoreError: false });
      lastWriteAt = -Infinity;
      await save(notJoined);
    }
    throw new Error('Leaderboard ID lost');
  };

  // Token refresh can invalidate the login during a Firestore request.
  // A network error alone leaves the saved player intact.
  const checkLoginAfterFailure = async () => {
    if (get().player) await verifyPlayer(loadApi()).catch(() => undefined);
  };

  const cleanupWeeks = () => {
    const today = getTodayKey();
    const { weeks, sent } = get();
    return [...new Set([...weeks, ...(sent ? [sent.week] : []), weekStartKey(today), weekStartKey(today, 1)])];
  };

  // Persist uncertainty before starting a request that might outlive the app.
  const invalidate = async (weeks: string[]) => {
    const { sent } = get();
    if (!sent || !weeks.includes(sent.week)) return;
    set({ sent: null, board: null });
    if (!(await save({ sent: null }))) throw new Error('Could not clear saved score');
  };

  const updateRow = async () => {
    const today = getTodayKey();
    const version = resetVersion;
    const saveRow = (change: Partial<LeaderboardSnapshot>) => save(change, version);
    if (!get().player) return;
    const api = loadApi();
    const uid = await verifyPlayer(api);
    if (version !== resetVersion) return;
    if (get().resetting) {
      await api.deleteScores(get().weeks, uid);
      if (!(await saveRow({ resetting: undefined, weeks: [], sent: null }))) throw new Error('Could not finish reset');
    }
    const progress = readGameProgress(today);
    if (!progress || version !== resetVersion) return;
    const week = weekStartKey(today);
    const points = boardPoints(progress.weekPoints, today);
    const { sent } = get();
    const sentPoints = sent?.week === week ? sent.points : 0;
    // The week that just ended stays up for players whose Sunday is not over.
    const oldWeeks = get().weeks.filter(item => item < weekStartKey(today, 1));
    const changed = points !== sentPoints || (points === 0 && get().weeks.includes(week));
    const canWrite = changed && (points === 0 || performance.now() - lastWriteAt >= MIN_WRITE_GAP_MS);
    if (!canWrite && oldWeeks.length === 0) return;

    const { player } = get();
    if (!player) return;

    if (canWrite && points === 0) {
      await invalidate([week]);
      await api.deleteScores([week], uid);
      await saveRow({ weeks: get().weeks.filter(item => item !== week) });
    } else if (canWrite) {
      if (!get().weeks.includes(week) && !(await saveRow({ weeks: [...get().weeks, week] }))) throw new Error('Could not save week');
      await invalidate([week]);
      if (version !== resetVersion) return;
      await api.writeScore(week, uid, player.name, points);
      lastWriteAt = performance.now();
      if (!(await saveRow({ sent: { week, points } }))) throw new Error('Could not save confirmed points');
    }

    for (const oldWeek of oldWeeks) {
      if (version !== resetVersion) return;
      if (!get().weeks.includes(oldWeek)) continue;
      await invalidate([oldWeek]);
      await api.deleteScores([oldWeek], uid);
      await saveRow({ weeks: get().weeks.filter(item => item !== oldWeek) });
    }
  };

  return {
    ...notJoined,
    loaded: false,
    lostId: false,
    board: null,
    boardError: false,
    scoreError: false,

    loadLeaderboard: async () => {
      if (get().loaded) return;
      return storageQueue.runLoad(async () => {
        if (get().loaded) return;
        try {
          const stored = await AsyncStorage.getItem(STORAGE_KEY);
          set({ ...(stored === null ? notJoined : parseStoredLeaderboard(stored)), loaded: true });
        } catch (e) {
          console.warn('Failed to load leaderboard:', e);
        }
      });
    },

    joinLeaderboard: async (name) => {
      let joined = false;
      await queue.enqueue(async () => {
        if (!get().loaded || get().player) return;
        try {
          const uid = await loadApi().signIn();
          set({ lostId: false, boardError: false, scoreError: false });
          joined = await save({ player: { uid, name }, weeks: [], sent: null });
        } catch (e) {
          console.warn('Failed to join the leaderboard:', e);
        }
      });
      return joined;
    },

    leaveLeaderboard: () => new Promise<boolean>(resolve => {
      let expired = false;
      const timer = setTimeout(() => {
        expired = true;
        resolve(false);
      }, 30000);
      void queue.enqueue(async () => {
        if (expired || !get().player) return;
        try {
          const api = loadApi();
          const uid = await verifyPlayer(api);
          const weeks = cleanupWeeks();
          if (expired) return;
          await invalidate(weeks);
          if (expired) return;
          await api.deleteScores(weeks, uid);
          if (expired || !(await save(notJoined))) return;
          // Keep account cleanup serialized with Join, outside the UI wait.
          resolve(true);
          lastWriteAt = -Infinity;
          set({ board: null, boardError: false, scoreError: false });
          await api.removePlayer();
        } catch (e) {
          await checkLoginAfterFailure();
          console.warn('Failed to leave the leaderboard:', e);
        }
      }).finally(() => {
        clearTimeout(timer);
        resolve(false);
      });
    }),

    prepareScoreReset: async () => {
      await get().loadLeaderboard();
      if (!get().loaded) return false;
      let saved = true;
      await storageQueue.enqueue(async () => {
        if (!get().player) return;
        resetVersion++;
        const change = { resetting: true, weeks: cleanupWeeks(), sent: null };
        set({ ...change, board: null });
        saved = await persist(change);
      });
      return saved;
    },

    syncScore: async () => {
      if (!isLeaderboardConfigured || !get().player) return;
      await queue.enqueue(async () => {
        try {
          await updateRow();
          set({ scoreError: false });
        } catch (e) {
          await checkLoginAfterFailure();
          if (get().player) set({ scoreError: true });
          console.warn('Failed to update the leaderboard:', e);
        }
      });
    },

    refreshBoard: async (force = false, expand = false) => {
      const { player, sent, board, boardError } = get();
      if (!isLeaderboardConfigured || !player) return;
      const week = weekStartKey(getTodayKey());
      const cached = board?.week === week && board.confirmed === sent ? board : null;
      const fresh = cached && performance.now() - cached.loadedAt < 60000;
      if (!force && !boardError && fresh && (!expand || cached.expanded || cached.rows.length < SHORT_BOARD)) return;
      const current = () => get().player === player && get().sent === sent && weekStartKey(getTodayKey()) === week;
      try {
        const api = loadApi();
        if (await api.currentUid() !== player.uid) {
          await queue.enqueue(async () => {
            if (current()) await verifyPlayer(api);
          });
          return;
        }
        const reuse = expand && !force && fresh && !boardError;
        const first = reuse ? cached.rows.slice(0, SHORT_BOARD) : await api.fetchTopRows(week);
        if (!current()) return;
        const all = expand && first.length === SHORT_BOARD
          ? [...first, ...await api.fetchTopRows(week, first[SHORT_BOARD - 1])]
          : first;
        const rows = all.filter(row =>
          row.uid !== player.uid || (sent?.week === week && row.points === sent.points));
        if (!current()) return;
        let position: number | null = null;
        if (sent?.week === week) {
          position = boardPosition(rows, sent.points);
          if (position > rows.length && rows.length >= SHORT_BOARD) position = await api.countPlayersAhead(week, sent.points) + 1;
        }
        if (current()) set({
          board: { week, rows, position, confirmed: sent, expanded: expand,
            loadedAt: reuse ? cached.loadedAt : performance.now() },
          boardError: false,
        });
      } catch (e) {
        console.warn('Failed to load the leaderboard:', e);
        if (current()) {
          set({ boardError: true });
          void queue.enqueue(checkLoginAfterFailure);
        }
      }
    },
  };
});

export function __resetLeaderboardStoreForTests() {
  queue.reset();
  storageQueue.reset();
  lastWriteAt = -Infinity;
  useLeaderboardStore.setState({ ...notJoined, lostId: false, loaded: false, board: null, boardError: false, scoreError: false });
}

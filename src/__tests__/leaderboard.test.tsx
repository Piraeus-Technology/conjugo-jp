import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AccessibilityInfo, Alert, AppState } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import ProgressScreen from '../screens/ProgressScreen';
import Leaderboard from '../components/Leaderboard';
import * as api from '../lib/leaderboardApi';
import { useFlashcardSessionStore } from '../store/flashcardSessionStore';
import { useFlashcardStatsStore } from '../store/flashcardStatsStore';
import { __resetLeaderboardStoreForTests, useLeaderboardStore } from '../store/leaderboardStore';
import { useQuizStore } from '../store/quizStore';
import { useSessionStore } from '../store/sessionStore';
import { boardPoints, boardPosition, type BoardRow } from '../utils/leaderboard';
import {
  NAME_ADJECTIVES, NAME_ANIMALS, formatNickname, isNickname, randomNickname, type Nickname,
} from '../utils/nickname';

jest.mock(
  '@react-native-async-storage/async-storage',
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true, useNavigation: () => ({ addListener: () => jest.fn() }) }));
jest.mock('../lib/firebaseConfig', () => ({ isLeaderboardConfigured: true }));
jest.mock('../lib/leaderboardApi', () => ({
  currentUid: jest.fn(), signIn: jest.fn(), writeScore: jest.fn(), deleteScores: jest.fn(),
  fetchTopRows: jest.fn(), countPlayersAhead: jest.fn(), removePlayer: jest.fn(),
}));

const server = jest.mocked(api);
const me: Nickname = [30, 18, 482]; // Swift Otter 482
const thisWeek = '2026-12-21';
const store = () => useLeaderboardStore.getState();
const saved = async () => JSON.parse((await AsyncStorage.getItem('leaderboard')) ?? 'null');
let rows: Map<string, BoardRow>; // keyed `week/uid`

/** Right quiz answers per day. */
function practice(days: Record<string, number>) {
  useQuizStore.setState({ loaded: true });
  useFlashcardStatsStore.setState({ loaded: true });
  useFlashcardSessionStore.setState({ sessions: [], loaded: true });
  useSessionStore.setState({
    sessions: Object.entries(days).map(([day, correct]) => ({ day, total: correct, correct, streak: 0 })), loaded: true,
  });
}

async function join() {
  await store().loadLeaderboard();
  expect(await store().joinLeaderboard(me)).toBe(true);
}

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date(2026, 11, 22, 12), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.clear();
  __resetLeaderboardStoreForTests();
  rows = new Map();
  server.currentUid.mockReset().mockResolvedValue('me');
  server.signIn.mockReset().mockResolvedValue('me');
  server.writeScore.mockReset().mockImplementation(async (week, uid, name, points) => {
    rows.set(`${week}/${uid}`, { uid, name, points });
  });
  server.deleteScores.mockReset().mockImplementation(async (weeks, uid) => { for (const week of weeks) rows.delete(`${week}/${uid}`); });
  server.fetchTopRows.mockReset().mockImplementation(async (week, after) => [...rows]
    .filter(([key]) => key.startsWith(week)).map(([, row]) => row).sort((a, b) => b.points - a.points).slice(after ? 10 : 0, after ? 50 : 10));
  server.countPlayersAhead.mockReset().mockResolvedValue(0);
  server.removePlayer.mockReset().mockResolvedValue(undefined);
  practice({ '2026-12-21': 5, '2026-12-22': 7, '2026-12-20': 90 });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('names', () => {
  it('stay inside the lists, which the server rules count too', () => {
    expect(isNickname(randomNickname(() => 0))).toBe(true);
    expect(randomNickname(() => 0.999999)).toEqual([NAME_ADJECTIVES.length - 1, NAME_ANIMALS.length - 1, 999]);
    expect(formatNickname(me)).toBe('Swift Otter 482');
    expect(formatNickname([400, 400, 123])).toBe('New Learner 123');
    const rules = readFileSync('firestore.rules', 'utf8');
    expect(rules).toContain(`data.name[0] < ${NAME_ADJECTIVES.length}`);
    expect(rules).toContain(`data.name[1] < ${NAME_ANIMALS.length}`);
  });
});

describe('points', () => {
  it('stop where the server rules do', () => {
    expect(boardPoints(1234, '2026-12-21')).toBe(1234);
    expect(boardPoints(99999, '2026-12-21')).toBe(15000);
    expect(boardPoints(99999, '2026-12-22')).toBe(30000);
    expect(boardPoints(999999, '2026-12-27')).toBe(100000);
  });

  it('share a position when they are equal', () => {
    const board = [300, 200, 200, 100].map((points, index) => ({ uid: `${index}`, name: me, points }));
    expect(board.map(row => boardPosition(board, row.points))).toEqual([1, 2, 2, 4]);
  });
});

describe('store', () => {
  it('contacts nobody before the player joins', async () => {
    await store().loadLeaderboard();
    await store().syncScore();
    await store().refreshBoard();
    expect(server.signIn).not.toHaveBeenCalled();
  });

  it('sends this week only, and only when the points changed', async () => {
    await join();
    await store().syncScore();
    expect(server.writeScore).toHaveBeenCalledWith(thisWeek, 'me', me, 120);
    jest.advanceTimersByTime(60000);
    await store().syncScore();
    expect(server.writeScore).toHaveBeenCalledTimes(1);
  });

  it('waits 30 elapsed seconds between writes even across clock changes', async () => {
    await join();
    await store().syncScore();
    jest.setSystemTime(new Date(2026, 11, 22, 1));
    practice({ '2026-12-22': 20 });
    await store().syncScore();
    expect(server.writeScore).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(30000);
    await store().syncScore();
    expect(server.writeScore).toHaveBeenLastCalledWith(thisWeek, 'me', me, 200);
  });

  it('remembers the attempted week after a lost write response and restart', async () => {
    await join();
    server.writeScore.mockImplementation(async (week, uid, name, points) => {
      rows.set(`${week}/${uid}`, { uid, name, points });
      throw new Error('the answer was lost');
    });
    await store().syncScore();
    __resetLeaderboardStoreForTests();
    await store().loadLeaderboard();
    expect(store().weeks).toContain(thisWeek);
    expect(await store().leaveLeaderboard()).toBe(true);
    expect(rows.size).toBe(0);
    expect(server.removePlayer).toHaveBeenCalledTimes(1);
    expect(await saved()).toEqual({ player: null, weeks: [], sent: null });
  });

  it('stays joined when leaving fails, because the row is still there', async () => {
    await join();
    await store().syncScore();
    server.deleteScores.mockRejectedValue(new Error('offline'));
    expect(await store().leaveLeaderboard()).toBe(false);
    expect(store().player).not.toBeNull();
    expect(server.removePlayer).not.toHaveBeenCalled();
  });

  it('repairs an unconfirmed deletion without new points', async () => {
    await join();
    await store().syncScore();
    server.deleteScores.mockImplementationOnce(async () => {
      rows.clear();
      throw new Error('lost response');
    });
    expect(await store().leaveLeaderboard()).toBe(false);
    await store().refreshBoard();
    expect(store().board?.position).toBeNull();
    jest.advanceTimersByTime(30000);
    await store().syncScore();
    expect(rows.get(`${thisWeek}/me`)?.points).toBe(120);
  });

  it('takes the row down when a reset clears the points', async () => {
    await join();
    await store().syncScore();
    practice({});
    await store().syncScore();
    expect(rows.size).toBe(0);
  });

  it('deletes both open weeks even with an empty saved list', async () => {
    await join();
    expect(await store().leaveLeaderboard()).toBe(true);
    expect(server.deleteScores).toHaveBeenCalledWith([thisWeek, '2026-12-14'], 'me');
  });

  it('saves reset cleanup before a stalled upload returns and ignores its confirmation', async () => {
    await join();
    let finish!: () => void;
    const stalled = new Promise<void>(resolve => { finish = resolve; });
    server.writeScore.mockReturnValueOnce(stalled);
    const upload = store().syncScore();
    await jest.advanceTimersByTimeAsync(0);
    expect(server.writeScore).toHaveBeenCalled();
    practice({});
    expect(await store().prepareScoreReset()).toBe(true);
    const pending = { resetting: true, weeks: [thisWeek, '2026-12-14'], sent: null };
    expect(await saved()).toMatchObject(pending);
    finish();
    await upload;
    expect(await saved()).toMatchObject(pending);
    await store().syncScore();
    expect(server.deleteScores).toHaveBeenCalledWith(pending.weeks, 'me');
  });

  it('remembers offline reset cleanup through restart and Monday', async () => {
    await join();
    await store().syncScore();
    server.deleteScores.mockRejectedValueOnce(new Error('offline'));
    practice({});
    await store().prepareScoreReset();
    await store().syncScore();
    __resetLeaderboardStoreForTests();
    await store().loadLeaderboard();
    jest.setSystemTime(new Date(2026, 11, 28, 12));
    practice({ '2026-12-28': 3 });
    await store().syncScore();
    expect([...rows.keys()]).toEqual(['2026-12-28/me']);
  });

  it('keeps the week that just ended and deletes older ones', async () => {
    await join();
    await store().syncScore();
    for (const [date, week] of [['2026-12-29', '2026-12-28'], ['2027-01-05', '2027-01-04']]) {
      const [year, month, day] = date.split('-').map(Number);
      jest.advanceTimersByTime(30000);
      jest.setSystemTime(new Date(year, month - 1, day, 12));
      practice({ [date]: 3 });
      await store().syncScore();
      expect(rows.has(`${week}/me`)).toBe(true);
    }
    expect([...rows.keys()].sort()).toEqual(['2026-12-28/me', '2027-01-04/me']);
  });

  it.each([null, 'another'])('requires Join again for a restored ID of %s', async uid => {
    await join();
    server.currentUid.mockResolvedValue(uid);
    await store().syncScore();
    expect(store().lostId).toBe(true);
    expect((await saved()).player).toBeNull();
    expect(server.signIn).toHaveBeenCalledTimes(1);
    expect(server.writeScore).not.toHaveBeenCalled();
  });

  it.each([1, 10, 11, 50, 51])('keeps tied position %i across expansion', async position => {
    for (let i = 1; i <= 51; i++) {
      rows.set(`${thisWeek}/p${i}`, { uid: `p${i}`, name: me, points: i < position ? 200 : 120 });
    }
    server.countPlayersAhead.mockResolvedValue(position - 1);
    await join();
    await store().syncScore();
    await store().refreshBoard();
    expect(store().board?.position).toBe(position);
    await store().refreshBoard(false, true);
    expect(store().board?.position).toBe(position);
    expect(store().board?.rows).toHaveLength(50);
  });

  it('caches a quick visit and counts players ahead outside the first page', async () => {
    await join();
    await store().syncScore();
    await store().refreshBoard();
    expect(store().board?.position).toBe(1);
    expect(server.countPlayersAhead).not.toHaveBeenCalled();
    for (let i = 0; i < 60; i++) rows.set(`${thisWeek}/p${i}`, { uid: `p${i}`, name: me, points: 500 + i });
    await store().refreshBoard();
    expect(server.fetchTopRows).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(60000);
    server.countPlayersAhead.mockResolvedValue(60);
    await store().refreshBoard();
    expect(store().board?.position).toBe(61);
  });
});

describe('board', () => {
  const show = () => render(<Leaderboard weekPoints={120} today="2026-12-22" />);

  it('keeps Leave reachable without replacing unreadable stars', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await join();
    await AsyncStorage.setItem('mastery', '{broken');
    const screen = render(<ProgressScreen />);
    expect(await screen.findByText('Could not load your progress.')).toBeTruthy();
    expect(screen.getByText('Leave the leaderboard')).toBeTruthy();
    expect(await AsyncStorage.getItem('mastery')).toBe('{broken');
  });

  it('recognizes a login invalidated during deletion', async () => {
    await join();
    server.deleteScores.mockImplementationOnce(async () => {
      server.currentUid.mockResolvedValue(null);
      throw new Error('token invalidated');
    });
    expect(await store().leaveLeaderboard()).toBe(false);
    expect(store().lostId).toBe(true);
  });

  it('answers Leave with the lost ID notice instead of claiming a deletion', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await join();
    const screen = show();
    await screen.findByLabelText(/you, 120 points/);
    server.currentUid.mockResolvedValue(null);
    fireEvent.press(screen.getByText('Leave the leaderboard'));
    await act(async () => { await alert.mock.calls[0][2]?.[1].onPress?.(); });
    expect(screen.getByText(/leaderboard ID was lost/)).toBeTruthy();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(server.deleteScores).not.toHaveBeenCalled();
  });

  it('reuses the expanded board on return until a new score is accepted', async () => {
    const listener = jest.spyOn(AppState, 'addEventListener');
    for (let i = 0; i < 51; i++) rows.set(`${thisWeek}/p${i}`, { uid: `p${i}`, name: me, points: 500 });
    server.countPlayersAhead.mockResolvedValue(51);
    await join();
    const screen = show();
    fireEvent.press(await screen.findByText('Show the top 50'));
    await screen.findByText('Show the top 10');
    const change = listener.mock.calls[listener.mock.calls.length - 1][1];
    const resume = () => act(async () => { change('inactive'); change('active'); });
    for (let i = 0; i < 3; i++) await resume();
    expect(server.fetchTopRows).toHaveBeenCalledTimes(2);
    expect(server.countPlayersAhead).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(30000);
    practice({ '2026-12-22': 20 });
    await resume();
    expect(screen.getByLabelText(/you, 200 points/)).toBeTruthy();
    expect(server.fetchTopRows).toHaveBeenCalledTimes(4);
    expect(server.countPlayersAhead).toHaveBeenCalledTimes(3);
  });

  it('refreshes when another sync sends more points', async () => {
    await join();
    const screen = show();
    await screen.findByLabelText(/you, 120 points/);
    jest.advanceTimersByTime(30000);
    practice({ '2026-12-22': 20 });
    await act(async () => { await store().syncScore(); });
    expect(await screen.findByLabelText(/you, 200 points/)).toBeTruthy();
  });

  it('says what joining sends, joins under the name shown, and leaves', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    rows.set(`${thisWeek}/a`, { uid: 'a', name: [0, 0, 100], points: 900 });
    const screen = show();
    await screen.findByText(/Joining puts this name and your points for the week/);
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    fireEvent.press(screen.getByText('Pick another name'));
    const shown = screen.getByText(/^[A-Z][a-z]+ [A-Z][a-z]+ [0-9]{3}$/).props.children;
    await act(async () => fireEvent.press(screen.getByText('Join the leaderboard')));
    expect(formatNickname(store().player!.name)).toBe(shown);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(shown);
    const name = formatNickname(store().player!.name);
    expect(await screen.findByLabelText('1. Brave Badger 100, 900 points')).toBeTruthy();
    expect(screen.getByLabelText(`2. ${name}, you, 120 points`)).toBeTruthy();

    fireEvent.press(screen.getByText('Leave the leaderboard'));
    await act(async () => { await alert.mock.calls[0][2]?.[1].onPress?.(); });
    expect(await screen.findByText('Join the leaderboard')).toBeTruthy();
    expect(rows.has(`${thisWeek}/me`)).toBe(false);
  });

  it('says so when joining fails', async () => {
    server.signIn.mockRejectedValue(new Error('offline'));
    const screen = show();
    fireEvent.press(await screen.findByText('Join the leaderboard'));
    expect(await screen.findByText(/Could not join/)).toBeTruthy();
    expect(await saved()).toBeNull();
  });

  it('shows ten players and the player below them until asked for more', async () => {
    for (let i = 0; i < 20; i++) rows.set(`${thisWeek}/p${i}`, { uid: `p${i}`, name: [1, 1, 100 + i], points: 1000 - i });
    server.countPlayersAhead.mockResolvedValue(20);
    await join();
    const screen = show();
    expect(await screen.findByLabelText('10. Bright Bear 109, 991 points')).toBeTruthy();
    expect(screen.queryByLabelText('11. Bright Bear 110, 990 points')).toBeNull();
    expect(screen.getByLabelText('21. Swift Otter 482, you, 120 points')).toBeTruthy();
    expect(server.fetchTopRows).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByText('Show the top 50'));
    expect(await screen.findByLabelText('11. Bright Bear 110, 990 points')).toBeTruthy();
    expect(screen.getAllByLabelText(/, you,/)).toHaveLength(1);
  });

  it('keeps a write error after reading and retries while open', async () => {
    await join();
    server.writeScore.mockRejectedValueOnce(new Error('offline'));
    const screen = show();
    expect(await screen.findByText('Try again')).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(await screen.findByLabelText(/you, 120 points/)).toBeTruthy();
    expect(screen.queryByText('Try again')).toBeNull();
  });

  it('offers another try when the server cannot be reached', async () => {
    await join();
    server.fetchTopRows.mockRejectedValueOnce(new Error('offline'));
    const screen = show();
    fireEvent.press(await screen.findByText('Try again'));
    expect(await screen.findByLabelText('1. Swift Otter 482, you, 120 points')).toBeTruthy();
    expect(screen.queryByText('Try again')).toBeNull();
  });
});

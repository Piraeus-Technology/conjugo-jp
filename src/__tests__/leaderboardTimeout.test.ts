import { deleteScores, writeScore } from '../lib/leaderboardApi';

const mockCommit = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('firebase/app', () => ({ initializeApp: jest.fn() }));
jest.mock('firebase/auth', () => ({ initializeAuth: jest.fn() }));
jest.mock('firebase/firestore/lite', () => ({
  getFirestore: jest.fn(), collection: jest.fn(), doc: jest.fn(), serverTimestamp: jest.fn(),
  setDoc: () => new Promise(() => {}),
  writeBatch: () => ({ delete: jest.fn(), commit: mockCommit }),
}));

it('blocks cleanup after a UI timeout until the stuck write is five minutes old', async () => {
  jest.useFakeTimers();
  try {
    const week = '2026-12-21';
    const timeout = expect(writeScore(week, 'me', [1, 2, 345], 120)).rejects.toThrow('in time');
    await jest.advanceTimersByTimeAsync(15000);
    await timeout;
    await expect(deleteScores([week], 'me')).rejects.toThrow('pending');
    expect(mockCommit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(285000);
    await deleteScores([week], 'me');
    expect(mockCommit).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

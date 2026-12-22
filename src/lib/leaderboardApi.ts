// Every call the app makes to Firebase. Loading this file starts Firebase, so only
// the leaderboard store may load it, and only after a player presses Join.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp } from 'firebase/app';
import {
  deleteUser,
  // @ts-expect-error -- exported by the React Native build, missing from the shared types
  getReactNativePersistence,
  initializeAuth,
  signInAnonymously,
  signOut,
} from 'firebase/auth';
import {
  collection,
  writeBatch,
  doc,
  documentId,
  startAfter,
  getCount,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore/lite';
import { BOARD_SIZE, SHORT_BOARD, MAX_COUNTED_AHEAD, type BoardRow } from '../utils/leaderboard';
import { isNickname, type Nickname } from '../utils/nickname';
import { firebaseConfig } from './firebaseConfig';

const TIMEOUT_MS = 15000;

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, {
  // The web build, used only for layout checks, has no such function.
  persistence: getReactNativePersistence?.(AsyncStorage),
});
const db = getFirestore(app);

const scores = (week: string) => collection(db, 'weeks', week, 'scores');

// A weak connection can leave a request open for minutes.
async function withTimeout<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The leaderboard did not answer in time')), TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The player's random ID. Creates one the first time. */
export async function signIn(): Promise<string> {
  await withTimeout(auth.authStateReady());
  const user = auth.currentUser ?? (await withTimeout(signInAnonymously(auth))).user;
  return user.uid;
}

export async function currentUid(): Promise<string | null> {
  await withTimeout(auth.authStateReady());
  return auth.currentUser?.uid ?? null;
}

// The UI timeout does not cancel the native request. Keep its slot until
// Firebase settles it, or abandon a stuck connection after five minutes.
let pending: { started: number } | undefined;
async function mutate(start: () => Promise<void>): Promise<void> {
  const started = performance.now();
  if (pending && started - pending.started < 300000) {
    throw new Error('A leaderboard change is still pending');
  }
  const slot = { started };
  pending = slot;
  await withTimeout(Promise.resolve().then(start).finally(() => {
    if (pending === slot) pending = undefined;
  }));
}

export function writeScore(week: string, uid: string, name: Nickname, points: number): Promise<void> {
  return mutate(() => setDoc(doc(scores(week), uid), { points, name: [...name], updatedAt: serverTimestamp() }));
}

export function deleteScores(weeks: string[], uid: string): Promise<void> {
  return mutate(() => {
    const batch = writeBatch(db);
    for (const week of weeks) batch.delete(doc(scores(week), uid));
    return batch.commit();
  });
}

export async function fetchTopRows(week: string, after?: BoardRow): Promise<BoardRow[]> {
  const ordered = query(scores(week), orderBy('points', 'desc'), orderBy(documentId(), 'desc'));
  const page = after
    ? query(ordered, startAfter(after.points, after.uid), limit(BOARD_SIZE - SHORT_BOARD))
    : query(ordered, limit(SHORT_BOARD));
  const snapshot = await withTimeout(getDocs(page));
  return snapshot.docs.flatMap(row => {
    const { name, points } = row.data();
    return isNickname(name) && Number.isInteger(points) ? [{ uid: row.id, name, points }] : [];
  });
}

export async function countPlayersAhead(week: string, points: number): Promise<number> {
  const ahead = query(scores(week), where('points', '>', points), limit(MAX_COUNTED_AHEAD));
  return (await withTimeout(getCount(ahead))).data().count;
}

/** Forget the random ID, here and on the server. */
export async function removePlayer(): Promise<void> {
  await withTimeout(auth.authStateReady());
  if (!auth.currentUser) return;
  try {
    await withTimeout(deleteUser(auth.currentUser));
  } catch {
    // An old login or a lost connection can prevent account deletion.
    // The rows are already gone, so forget the login locally.
    await withTimeout(signOut(auth));
  }
}

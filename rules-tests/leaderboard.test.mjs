// Runs against the local Firestore emulator: `npm run test:rules` (needs Java).
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc,
  Timestamp, where,
} from 'firebase/firestore';

const DAY = 24 * 60 * 60 * 1000;
const monday = (weeksAway = 0) => {
  const now = new Date();
  const sinceMonday = (now.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - sinceMonday + weeksAway * 7));
};
const key = date => date.toISOString().slice(0, 10);
const week = key(monday());
const score = (change = {}) => ({ points: 120, name: [3, 18, 482], updatedAt: serverTimestamp(), ...change });

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-conjugo-jp',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
beforeEach(() => env.clearFirestore());
after(() => env.cleanup());

const db = uid => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const row = (who, owner = who, inWeek = week) => doc(db(who), 'weeks', inWeek, 'scores', owner);
const seed = (owner, data, inWeek = week) => env.withSecurityRulesDisabled(context =>
  setDoc(doc(context.firestore(), 'weeks', inWeek, 'scores', owner), data));
const ago = ms => Timestamp.fromMillis(Date.now() - ms);

test('a player writes and deletes their own row but cannot read it directly', async () => {
  await assertSucceeds(setDoc(row('ann'), score()));
  await assertFails(getDoc(row('ann')));
  await assertSucceeds(deleteDoc(row('ann')));
});

test('nobody touches a row that is not theirs', async () => {
  await seed('ann', score({ updatedAt: ago(DAY) }));
  await assertFails(setDoc(row('bob', 'ann'), score()));
  await assertFails(deleteDoc(row('bob', 'ann')));
  await assertFails(setDoc(row(null, 'ann'), score()));
  await assertFails(getDoc(row(null, 'ann')));
});

test('the board and the count of players ahead can be read, up to 500 rows', async () => {
  await seed('ann', score());
  const scores = collection(db('bob'), 'weeks', week, 'scores');
  await assertSucceeds(getDocs(query(scores, orderBy('points', 'desc'), limit(50))));
  await assertSucceeds(getCountFromServer(query(scores, where('points', '>', 10), limit(500))));
  await assertFails(getDocs(query(scores, limit(501))));
  await assertFails(getDocs(scores));
  await assertFails(getDocs(query(collection(db(null), 'weeks', week, 'scores'), limit(50))));
});

test('past and future boards reject both lists and counts', async () => {
  for (const offset of [-2, 2]) {
    const scores = collection(db('ann'), 'weeks', key(monday(offset)), 'scores');
    await assertFails(getDocs(query(scores, orderBy('points', 'desc'), limit(10))));
    await assertFails(getCountFromServer(query(scores, where('points', '>', 10), limit(500))));
  }
});

test('updates are at least 20 seconds apart, and points may go down', async () => {
  await seed('ann', score({ updatedAt: ago(5000) }));
  await assertFails(setDoc(row('ann'), score({ points: 130 })));
  await seed('ann', score({ updatedAt: ago(25000) }));
  await assertSucceeds(setDoc(row('ann'), score({ points: 10 })));
});

test('a score has exactly the expected fields, in range', async () => {
  const today = Math.floor((Date.now() - (monday().getTime() - 14 * 60 * 60 * 1000)) / DAY) + 1;
  await assertSucceeds(setDoc(row('max'), score({ points: Math.min(100000, 15000 * today) })));
  for (const bad of [
    { points: 0 }, { points: -5 }, { points: 1.5 }, { points: '120' }, { points: 100001 },
    ...(today < 7 ? [{ points: 15000 * today + 1 }] : []),
    { name: [32, 0, 100] }, { name: [0, 32, 100] }, { name: [-1, 0, 100] }, { name: [0, 0, 99] },
    { name: [0, 0, 1000] }, { name: [0, 0] }, { name: 'Ann' }, { name: ['a', 0, 100] },
    { updatedAt: ago(1000) }, { extra: 'text' },
  ]) await assertFails(setDoc(row('ann'), score(bad)), JSON.stringify(bad));
  await assertFails(setDoc(row('ann'), { points: 120, name: [3, 18, 482] }));
});

test('closed weeks and invalid week keys reject scores', async () => {
  for (const bad of [
    key(monday(-2)), key(monday(2)), key(new Date(monday().getTime() + DAY)), '2026-02-30', 'now', '2026-1-5',
  ]) await assertFails(setDoc(row('ann', 'ann', bad), score({ points: 10 })), bad);
});

test('an old row can still be deleted by its owner', async () => {
  const old = key(monday(-3));
  await seed('ann', score({ updatedAt: ago(20 * DAY) }), old);
  await assertSucceeds(deleteDoc(row('ann', 'ann', old)));
});

test('nothing else in the database is open', async () => {
  await assertFails(setDoc(doc(db('ann'), 'weeks', week), { a: 1 }));
  await assertFails(getDoc(doc(db('ann'), 'users', 'ann')));
});

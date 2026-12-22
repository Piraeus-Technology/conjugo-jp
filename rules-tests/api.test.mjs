import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { compileFunction } from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const app = require('firebase/app');
// Auth (CommonJS) and Firestore Lite (ESM) must register on the same app.
const url = pathToFileURL(require.resolve('@firebase/app')).href;
const hooks = registerHooks({
  resolve(id, context, next) {
    return id === '@firebase/app' ? { url, shortCircuit: true } : next(id, context);
  },
});
const auth = require(require.resolve('@firebase/auth').replace('/node/', '/rn/'));
const lite = require(require.resolve('@firebase/firestore/lite').replace('index.node.cjs', 'index.rn.esm'));
hooks.deregister();

const storage = workerData?.storage ?? new Map();
const modules = {
  'firebase/app': app,
  './firebaseConfig': { firebaseConfig: { projectId: 'demo-conjugo-jp', apiKey: 'demo-key' } },
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async key => storage.get(key) ?? null,
      setItem: async (key, value) => storage.set(key, value),
      removeItem: async key => storage.delete(key),
    },
  },
  'firebase/auth': {
    ...auth,
    initializeAuth(...args) {
      const client = auth.initializeAuth(...args);
      auth.connectAuthEmulator(client, 'http://127.0.0.1:9099', { disableWarnings: true });
      return client;
    },
  },
  'firebase/firestore/lite': {
    ...lite,
    getFirestore(...args) {
      const db = lite.getFirestore(...args);
      lite.connectFirestoreEmulator(db, '127.0.0.1', 8085);
      return db;
    },
  },
};

function load(id) {
  if (modules[id]) return modules[id];
  const file = new URL('../src/lib/' + id + '.ts', import.meta.url);
  const source = readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  compileFunction(outputText, ['require', 'exports'], { filename: file.pathname })(load, exports);
  return exports;
}

if (!isMainThread) {
  const { uid, week } = workerData;
  const restarted = load('./leaderboardApi');
  assert.equal(await restarted.currentUid(), uid);
  await restarted.deleteScores([week], uid);
  assert.deepEqual(await restarted.fetchTopRows(week), []);
  await restarted.removePlayer();
  assert.equal(await restarted.currentUid(), null);
  await app.deleteApp(app.getApp());
} else {
  test('React Native login survives restart and can remove its score', async t => {
    assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST);
    t.after(() => Promise.all(app.getApps().map(app.deleteApp)));
    const monday = new Date();
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const week = monday.toISOString().slice(0, 10);
    const name = [3, 18, 482];
    const api = load('./leaderboardApi');
    const uid = await api.signIn();
    await api.writeScore(week, uid, name, 120);
    assert.deepEqual(await api.fetchTopRows(week), [{ uid, name, points: 120 }]);
    assert.equal(await api.countPlayersAhead(week, 100), 1);
    assert.ok([...storage.values()].some(value => JSON.parse(value).uid === uid), 'login missing from AsyncStorage');

    // A fresh JS runtime shares only the copied storage, never Firebase's in-memory login.
    const worker = new Worker(new URL(import.meta.url), { workerData: { storage, uid, week } });
    const [exitCode] = await once(worker, 'exit');
    assert.equal(exitCode, 0);
  });
}

import {
  RANKS,
  buildGameProgress,
  pointsFor,
  rankIndexFor,
  weekStartKey,
} from '../utils/game';
import { RANK_IMAGES } from '../utils/rankImages';
import { applyMasteryResult, EMPTY_MASTERY, parseStoredMastery, seedStarsFromWeights, serializeMastery } from '../utils/mastery';
import { applyVerbResult, type VerbWeightState } from '../utils/spacedRepetition';

describe('points and ranks', () => {
  it('scores a quiz answer at 10 and a flashcard at 5', () => {
    expect(pointsFor(3, 4)).toBe(50);
  });

  it('moves up exactly at each threshold', () => {
    RANKS.forEach((rank, index) => {
      expect(rankIndexFor(rank.points)).toBe(index);
      if (index > 0) expect(rankIndexFor(rank.points - 1)).toBe(index - 1);
    });
    expect(RANKS).toHaveLength(20);
    expect(RANK_IMAGES).toHaveLength(RANKS.length);
    expect(rankIndexFor(5_000_000)).toBe(19);
  });
});

describe('weeks', () => {
  it.each([
    ['2026-12-21', '2026-12-21'], // Monday
    ['2026-12-27', '2026-12-21'], // Sunday
    ['2027-01-03', '2026-12-28'], // across the year
    ['2028-03-01', '2028-02-28'], // across a leap day
  ])('puts %s in the week of %s', (day, monday) => {
    expect(weekStartKey(day)).toBe(monday);
  });

  it('steps back a whole week', () => {
    expect(weekStartKey('2027-01-03', 1)).toBe('2026-12-21');
  });
});

describe('progress from a hand-built history', () => {
  // Tuesday 2026-12-22. This week: Mon and Tue. Last week: Sun the 20th and Mon the 14th.
  const history = {
    quizCorrect: 150,
    cardCorrect: 40,
    quizDays: [
      { day: '2026-12-22', total: 12, correct: 9 },
      { day: '2026-12-20', total: 10, correct: 5 },
      { day: '2026-12-14', total: 4, correct: 4 },
      { day: '2026-12-13', total: 50, correct: 50 },
    ],
    cardDays: [
      { day: '2026-12-22', reviewed: 6, correct: 4 },
      { day: '2026-12-21', reviewed: 8, correct: 8 },
      { day: '2026-12-20', reviewed: 2, correct: 1 },
    ],
    today: '2026-12-22',
  };

  it('adds both tabs into points, today, the streak and each week', () => {
    expect(buildGameProgress(history)).toEqual({
      points: 1700, // 150 x 10 + 40 x 5
      rankIndex: 5, // 三毛猫 starts at 1,500
      nextRank: RANKS[6],
      pointsToNextRank: 500,
      rankFraction: 200 / 700,
      answersToday: 18,
      streak: 3, // the 22nd, 21st (cards only) and 20th
      weekPoints: 90 + 20 + 40,
      lastWeekPoints: 50 + 5 + 40,
    });
  });

  it('keeps the streak through a day that has not been practiced yet, and drops it a day later', () => {
    expect(buildGameProgress({ ...history, today: '2026-12-23' }).streak).toBe(3);
    expect(buildGameProgress({ ...history, today: '2026-12-24' }).streak).toBe(0);
  });

  it('leaves days ahead of today out of the week', () => {
    const quizDays = [...history.quizDays, { day: '2026-12-25', total: 100, correct: 100 }];
    expect(buildGameProgress({ ...history, quizDays }).weekPoints).toBe(150);
  });

  it('starts at the first rank and stops at the last', () => {
    const empty = buildGameProgress({ quizCorrect: 0, cardCorrect: 0, quizDays: [], cardDays: [], today: '2026-12-22' });
    expect(empty).toMatchObject({ points: 0, rankIndex: 0, rankFraction: 0, streak: 0, answersToday: 0 });
    const top = buildGameProgress({ ...history, quizCorrect: 20000 });
    expect(top).toMatchObject({ rankIndex: 19, nextRank: null, pointsToNextRank: 0, rankFraction: 1 });
  });
});

describe('mastery stars', () => {
  it('adds a star for a right answer, takes one for a miss, and stays between 0 and 3', () => {
    let state = applyMasteryResult(EMPTY_MASTERY, '食べる', 'verb:te', false);
    expect(state.words).toEqual({});
    for (let i = 0; i < 4; i++) state = applyMasteryResult(state, '食べる', 'verb:te', true);
    expect(state.words).toEqual({ 食べる: 3 });
    state = applyMasteryResult(state, '食べる', 'verb:nai', false);
    expect(state.words).toEqual({ 食べる: 2 });
    expect(state.forms).toEqual({ 'verb:te': { correct: 4, total: 5 }, 'verb:nai': { correct: 0, total: 1 } });
  });

  it('counts a pair toward its stars but not toward any form', () => {
    expect(applyMasteryResult(EMPTY_MASTERY, 'pair:開く/開ける', null, true))
      .toEqual({ words: { 'pair:開く/開ける': 1 }, forms: {} });
  });

  it('estimates starting stars from weights after practice at different intervals', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const answered = (gaps: number[], results: boolean[]) => {
      let state: VerbWeightState = { weights: {}, lastPracticedAt: {} };
      let now = Date.UTC(2026, 11, 1);
      results.forEach((correct, i) => {
        now += gaps[i];
        state = applyVerbResult(state, '食べる', correct, now);
      });
      return seedStarsFromWeights(state.weights)['食べる'] ?? 0;
    };
    // The first hit gives 0.7 exactly. Drift applies between answers.
    expect(answered([0], [true])).toBe(1);
    expect(answered([0, 5000], [true, true])).toBe(2);
    expect(answered([0, 5000, 5000], [true, true, true])).toBe(3);
    expect(answered([0, DAY, DAY], [true, true, true])).toBe(3);
    expect(answered([0, 4 * DAY, 4 * DAY], [true, true, true])).toBe(2);
    expect(answered([0], [false])).toBe(0);
    expect(answered([0, 5000], [true, false])).toBe(0);
  });

  it('round-trips, drops unusable entries, and refuses data it cannot read', () => {
    const state = { words: { 食べる: 2 }, forms: { 'verb:te': { correct: 1, total: 2 } } };
    expect(parseStoredMastery(serializeMastery(state))).toEqual(state);
    expect(parseStoredMastery(JSON.stringify({
      words: { a: 9, b: -1, c: 'x', d: 1 },
      forms: { ok: { correct: 1, total: 1 }, bad: { correct: 3, total: 1 }, worse: null },
    }))).toEqual({ words: { a: 3, d: 1 }, forms: { ok: { correct: 1, total: 1 } } });
    expect(() => parseStoredMastery('[]')).toThrow('Invalid mastery data');
    expect(() => parseStoredMastery('null')).toThrow('Invalid mastery data');
  });
});

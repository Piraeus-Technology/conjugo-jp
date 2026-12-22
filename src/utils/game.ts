// Points, ranks, the daily goal and the practice streak, all worked out from
// totals the quiz and flashcard stores already save. Nothing here is stored, so
// a learner's rank reflects everything they practiced before ranks existed.
// Free of zustand and AsyncStorage, like spacedRepetition.ts.
import { computeStreak } from './activityCalendar';
import { dateToDayKey } from './dayKey';

/** For a right quiz answer, and for a flashcard the learner got. */
export const ANSWER_POINTS = 10;

export const DAILY_GOALS: readonly number[] = [10, 20, 50, 100];
export const DEFAULT_DAILY_GOAL = 20;
export const MAX_DAILY_GOAL = 999;

export function isDailyGoal(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_DAILY_GOAL;
}

export interface QuizDay {
  day: string; // 'YYYY-MM-DD'
  total: number;
  correct: number;
}

export interface CardDay {
  day: string; // 'YYYY-MM-DD'
  reviewed: number;
  correct: number;
}

export interface Rank {
  name: string;
  /** How to say the name, for a learner who cannot read it yet. */
  reading: string;
  /** The name in English. Screen readers use this one. */
  meaning: string;
  points: number;
}

// Cats, after the welcoming cat on the app's icon.
export const RANKS: readonly Rank[] = [
  { name: '子猫', reading: 'koneko', meaning: 'Kitten', points: 0 },
  { name: '飼い猫', reading: 'kaineko', meaning: 'House cat', points: 100 },
  { name: '黒猫', reading: 'kuroneko', meaning: 'Black cat', points: 300 },
  { name: '白猫', reading: 'shironeko', meaning: 'White cat', points: 600 },
  { name: 'トラ猫', reading: 'toraneko', meaning: 'Tabby cat', points: 1000 },
  { name: '三毛猫', reading: 'mikeneko', meaning: 'Calico cat', points: 1500 },
  { name: '野良猫', reading: 'noraneko', meaning: 'Street cat', points: 2200 },
  { name: 'ボス猫', reading: 'bosuneko', meaning: 'Boss cat', points: 3000 },
  { name: '山猫', reading: 'yamaneko', meaning: 'Wildcat', points: 4000 },
  { name: '看板猫', reading: 'kanban-neko', meaning: 'Shop cat', points: 5500 },
  { name: '猫駅長', reading: 'neko-ekichō', meaning: 'Stationmaster cat', points: 7500 },
  { name: '忍者猫', reading: 'ninja-neko', meaning: 'Ninja cat', points: 10000 },
  { name: '侍猫', reading: 'samurai-neko', meaning: 'Samurai cat', points: 14000 },
  { name: '将軍猫', reading: 'shōgun-neko', meaning: 'Shogun cat', points: 19000 },
  { name: '福猫', reading: 'fukuneko', meaning: 'Fortune cat', points: 25000 },
  { name: '化け猫', reading: 'bakeneko', meaning: 'Shapeshifter cat', points: 33000 },
  { name: '猫又', reading: 'nekomata', meaning: 'Two-tailed cat', points: 43000 },
  { name: '招き猫', reading: 'maneki-neko', meaning: 'Welcoming cat', points: 55000 },
  { name: '金の招き猫', reading: 'kin no maneki-neko', meaning: 'Golden welcoming cat', points: 70000 },
  { name: '猫神', reading: 'nekogami', meaning: 'Cat god', points: 100000 },
];

export function pointsFor(quizCorrect: number, cardCorrect: number): number {
  return (quizCorrect + cardCorrect) * ANSWER_POINTS;
}

export function rankIndexFor(points: number): number {
  let index = 0;
  while (index + 1 < RANKS.length && points >= RANKS[index + 1].points) index++;
  return index;
}

/** The Monday that starts the week containing `day`. */
export function weekStartKey(day: string, weeksBack = 0): string {
  const [year, month, date] = day.split('-').map(Number);
  const daysSinceMonday = (new Date(year, month - 1, date).getDay() + 6) % 7;
  // Date arithmetic on calendar parts, so a clock change cannot move the day.
  return dateToDayKey(new Date(year, month - 1, date - daysSinceMonday - weeksBack * 7));
}

export interface GameProgress {
  points: number;
  rankIndex: number;
  /** Null at the top rank. */
  nextRank: Rank | null;
  pointsToNextRank: number;
  /** 0 to 1, from this rank's threshold to the next one. */
  rankFraction: number;
  answersToday: number;
  streak: number;
  weekPoints: number;
  lastWeekPoints: number;
}

export function buildGameProgress({ quizCorrect, cardCorrect, quizDays, cardDays, today }: {
  quizCorrect: number;
  cardCorrect: number;
  quizDays: readonly QuizDay[];
  cardDays: readonly CardDay[];
  today: string;
}): GameProgress {
  const days = new Map<string, { answers: number; points: number }>();
  const add = (day: string, answers: number, points: number) => {
    const existing = days.get(day);
    days.set(day, { answers: (existing?.answers ?? 0) + answers, points: (existing?.points ?? 0) + points });
  };
  for (const session of quizDays) add(session.day, session.total, pointsFor(session.correct, 0));
  for (const session of cardDays) add(session.day, session.reviewed, pointsFor(0, session.correct));

  const thisWeek = weekStartKey(today);
  const lastWeek = weekStartKey(today, 1);
  let weekPoints = 0;
  let lastWeekPoints = 0;
  for (const [day, { points: dayPoints }] of days) {
    if (day > today) continue; // a clock that was once set ahead
    if (day >= thisWeek) weekPoints += dayPoints;
    else if (day >= lastWeek) lastWeekPoints += dayPoints;
  }

  const points = pointsFor(quizCorrect, cardCorrect);
  const rankIndex = rankIndexFor(points);
  const rank = RANKS[rankIndex];
  const nextRank = RANKS[rankIndex + 1] ?? null;
  return {
    points,
    rankIndex,
    nextRank,
    pointsToNextRank: nextRank ? nextRank.points - points : 0,
    rankFraction: nextRank ? (points - rank.points) / (nextRank.points - rank.points) : 1,
    answersToday: days.get(today)?.answers ?? 0,
    streak: computeStreak(day => (days.get(day)?.answers ?? 0) > 0, today),
    weekPoints,
    lastWeekPoints,
  };
}

export function formatPoints(points: number): string {
  return points.toLocaleString('en-US');
}

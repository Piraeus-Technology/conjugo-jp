// Points, ranks, the daily goal and the practice streak, all worked out from
// totals the quiz and flashcard stores already save. Nothing here is stored, so
// a learner's rank reflects everything they practiced before ranks existed.
// Free of zustand and AsyncStorage, like spacedRepetition.ts.
import { computeStreak } from './activityCalendar';
import { dateToDayKey } from './dayKey';

export const QUIZ_POINTS = 10;
export const CARD_POINTS = 5;

export const DAILY_GOALS = [10, 20, 30, 50] as const;
export type DailyGoal = (typeof DAILY_GOALS)[number];
export const DEFAULT_DAILY_GOAL: DailyGoal = 20;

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
  /** The same rank for a learner who cannot read 級 or 段 yet, and for screen readers. */
  reading: string;
  points: number;
}

export const RANKS: readonly Rank[] = [
  { name: '10級', reading: '10-kyū', points: 0 },
  { name: '9級', reading: '9-kyū', points: 100 },
  { name: '8級', reading: '8-kyū', points: 300 },
  { name: '7級', reading: '7-kyū', points: 600 },
  { name: '6級', reading: '6-kyū', points: 1000 },
  { name: '5級', reading: '5-kyū', points: 1500 },
  { name: '4級', reading: '4-kyū', points: 2200 },
  { name: '3級', reading: '3-kyū', points: 3000 },
  { name: '2級', reading: '2-kyū', points: 4000 },
  { name: '1級', reading: '1-kyū', points: 5500 },
  { name: '初段', reading: '1-dan', points: 7500 },
  { name: '二段', reading: '2-dan', points: 10000 },
  { name: '三段', reading: '3-dan', points: 14000 },
  { name: '四段', reading: '4-dan', points: 19000 },
  { name: '五段', reading: '5-dan', points: 25000 },
  { name: '六段', reading: '6-dan', points: 33000 },
  { name: '七段', reading: '7-dan', points: 43000 },
  { name: '八段', reading: '8-dan', points: 55000 },
  { name: '九段', reading: '9-dan', points: 70000 },
  { name: '十段', reading: '10-dan', points: 100000 },
];

export function pointsFor(quizCorrect: number, cardCorrect: number): number {
  return quizCorrect * QUIZ_POINTS + cardCorrect * CARD_POINTS;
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

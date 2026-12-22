import type { Nickname } from './nickname';

export const SHORT_BOARD = 10;
export const BOARD_SIZE = 50;
/** With more players ahead than this, the board says "500+" instead of counting on. */
export const MAX_COUNTED_AHEAD = 500;

// The same ceilings as firestore.rules, which refuses anything above them. They
// are far beyond real practice: 1,500 right quiz answers in one day.
const MAX_POINTS_PER_DAY = 15000;
const MAX_POINTS_PER_WEEK = 100000;

export interface BoardRow {
  uid: string;
  name: Nickname;
  points: number;
}

/** This week's points as the board accepts them. */
export function boardPoints(weekPoints: number, today: string): number {
  const [year, month, date] = today.split('-').map(Number);
  const daysIntoWeek = (new Date(year, month - 1, date).getDay() + 6) % 7 + 1;
  return Math.min(weekPoints, daysIntoWeek * MAX_POINTS_PER_DAY, MAX_POINTS_PER_WEEK);
}

/** Players with the same points share a position. */
export function boardPosition(rows: readonly BoardRow[], points: number): number {
  return rows.filter(row => row.points > points).length + 1;
}

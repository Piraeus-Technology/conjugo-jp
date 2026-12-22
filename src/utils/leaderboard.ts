import type { Nickname } from './nickname';

export const SHORT_BOARD = 10;
export const BOARD_SIZE = 50;
/** With this many players ahead, the board says "500+" instead of counting on. */
export const MAX_COUNTED_AHEAD = 500;

// The server counts days from the earliest time zone, so its daily
// allowance is at least as high as the local one.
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

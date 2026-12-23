// Mastery count per word (called stars here) and right/wrong counts per form. Pure, so the store
// and the Progress screen share one set of rules.
import { isStoredCount } from './storedLearningData';
import type { VerbWeightMap } from './spacedRepetition';

export const MAX_STARS = 3;
/** A form's accuracy is shown once it has this many answers. */
export const MIN_FORM_ANSWERS = 10;

export interface FormTally {
  correct: number;
  total: number;
}

export interface MasteryState {
  /** Spaced-repetition key to stars, 1 to 3. A word with no stars is left out. */
  words: Record<string, number>;
  /** verb:<form> or adj:<form>. */
  forms: Record<string, FormTally>;
}

export const EMPTY_MASTERY: MasteryState = { words: {}, forms: {} };
const MASTERY_SCHEMA_VERSION = 1;

/** A right answer adds one and a miss takes one back. At MAX_STARS the word is mastered. */
export function applyMasteryResult(
  current: MasteryState,
  key: string,
  formKey: string | null,
  correct: boolean,
): MasteryState {
  const stars = Math.min(MAX_STARS, Math.max(0, (current.words[key] ?? 0) + (correct ? 1 : -1)));
  const words = { ...current.words, [key]: stars };
  if (stars === 0) delete words[key];
  if (formKey === null) return { words, forms: current.forms };
  const tally = current.forms[formKey] ?? { correct: 0, total: 0 };
  return {
    words,
    forms: {
      ...current.forms,
      [formKey]: { correct: tally.correct + (correct ? 1 : 0), total: tally.total + 1 },
    },
  };
}

/**
 * Estimate starting stars from weights. A right answer multiplies the
 * weight by 0.7, but drift between answers and misses prevent an exact
 * reconstruction of the learner's history.
 */
export function seedStarsFromWeights(weights: VerbWeightMap): Record<string, number> {
  const words: Record<string, number> = {};
  for (const [key, weight] of Object.entries(weights)) {
    if (!(weight > 0)) continue;
    const stars = Math.min(MAX_STARS, Math.round(Math.log(weight) / Math.log(0.7)));
    if (stars > 0) words[key] = stars;
  }
  return words;
}

export function parseStoredMastery(stored: string): MasteryState {
  const parsed = JSON.parse(stored) as { words?: unknown; forms?: unknown } | null;
  if (!isRecord(parsed) || !isRecord(parsed.words) || !isRecord(parsed.forms)) {
    throw new Error('Invalid mastery data');
  }
  const words: Record<string, number> = {};
  for (const [key, stars] of Object.entries(parsed.words)) {
    if (isStoredCount(stars) && stars > 0) words[key] = Math.min(MAX_STARS, stars);
  }
  const forms: Record<string, FormTally> = {};
  for (const [key, tally] of Object.entries(parsed.forms)) {
    if (!isRecord(tally)) continue;
    const { correct, total } = tally;
    if (isStoredCount(correct) && isStoredCount(total) && correct <= total) forms[key] = { correct, total };
  }
  return { words, forms };
}

export function serializeMastery({ words, forms }: MasteryState): string {
  return JSON.stringify({ version: MASTERY_SCHEMA_VERSION, words, forms });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

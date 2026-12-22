// Leaderboard names are picked from these lists, never typed, so nobody can put
// personal details or abuse on a public board. A name is stored as two list
// positions and a number. Only ever add to the end of a list: moving a word
// renames everyone who has it. firestore.rules checks the list lengths too.
export const NAME_ADJECTIVES = [
  'Brave', 'Bright', 'Calm', 'Cheerful', 'Clever', 'Cozy', 'Curious', 'Daring',
  'Eager', 'Fearless', 'Friendly', 'Gentle', 'Golden', 'Happy', 'Honest', 'Jolly',
  'Kind', 'Lively', 'Lucky', 'Merry', 'Mighty', 'Nimble', 'Patient', 'Playful',
  'Polite', 'Proud', 'Quick', 'Quiet', 'Steady', 'Sunny', 'Swift', 'Wise',
] as const;

export const NAME_ANIMALS = [
  'Badger', 'Bear', 'Crane', 'Deer', 'Dolphin', 'Dragonfly', 'Eagle', 'Falcon',
  'Firefly', 'Fox', 'Frog', 'Gecko', 'Hare', 'Hedgehog', 'Heron', 'Koala',
  'Lion', 'Lynx', 'Otter', 'Owl', 'Panda', 'Penguin', 'Rabbit', 'Raccoon',
  'Robin', 'Salmon', 'Seal', 'Sparrow', 'Squirrel', 'Tiger', 'Turtle', 'Whale',
] as const;

const MIN_NUMBER = 100;
const MAX_NUMBER = 999;

/** Position in NAME_ADJECTIVES, position in NAME_ANIMALS, three-digit number. */
export type Nickname = readonly [number, number, number];

export function randomNickname(random: () => number = Math.random): Nickname {
  const pick = (count: number) => Math.min(count - 1, Math.floor(random() * count));
  return [
    pick(NAME_ADJECTIVES.length),
    pick(NAME_ANIMALS.length),
    MIN_NUMBER + pick(MAX_NUMBER - MIN_NUMBER + 1),
  ];
}

export function isNickname(value: unknown): value is Nickname {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isInteger)) return false;
  const [adjective, animal, number] = value;
  return adjective >= 0 && animal >= 0 && number >= MIN_NUMBER && number <= MAX_NUMBER;
}

/** A newer version of the app may know words this one does not. */
export function formatNickname([adjective, animal, number]: Nickname): string {
  return `${NAME_ADJECTIVES[adjective] ?? 'New'} ${NAME_ANIMALS[animal] ?? 'Learner'} ${number}`;
}

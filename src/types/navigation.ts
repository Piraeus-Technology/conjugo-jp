export type PracticeSettingsParams = { mode: 'quiz' | 'flashcards' };

export type SearchStackParamList = {
  SearchHome: undefined;
  Conjugation: { verb: string; highlightForm?: string };
  Adjective: { word: string; highlightForm?: string };
};

export type QuizStackParamList = {
  QuizMain: undefined;
  Progress: undefined;
  PracticeSettings: PracticeSettingsParams;
};

export type FlashcardStackParamList = {
  FlashcardMain: undefined;
  Progress: undefined;
  PracticeSettings: PracticeSettingsParams;
};

export type MoreStackParamList = {
  MoreMain: undefined;
  Progress: undefined;
  Stats: undefined;
  FlashcardStats: undefined;
};

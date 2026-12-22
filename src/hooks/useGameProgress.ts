import { useEffect, useMemo } from 'react';
import { useFlashcardSessionStore } from '../store/flashcardSessionStore';
import { useFlashcardStatsStore } from '../store/flashcardStatsStore';
import { useGameStore } from '../store/gameStore';
import { useQuizStore } from '../store/quizStore';
import { useSessionStore } from '../store/sessionStore';
import { buildGameProgress, type GameProgress } from '../utils/game';

/** Load everything points, ranks, the goal and the streak are worked out from. */
export function loadGameProgress(): void {
  void useQuizStore.getState().loadStats();
  void useFlashcardStatsStore.getState().loadStats();
  void useSessionStore.getState().loadSessions();
  void useFlashcardSessionStore.getState().loadSessions();
  void useGameStore.getState().loadGame();
}

/** The current progress, or null until every store it depends on has loaded. */
export function readGameProgress(today: string): GameProgress | null {
  const quiz = useQuizStore.getState();
  const cards = useFlashcardStatsStore.getState();
  const quizSessions = useSessionStore.getState();
  const cardSessions = useFlashcardSessionStore.getState();
  if (!quiz.loaded || !cards.loaded || !quizSessions.loaded || !cardSessions.loaded) return null;
  return buildGameProgress({
    quizCorrect: quiz.totalCorrect,
    cardCorrect: cards.totalCorrect,
    quizDays: quizSessions.sessions,
    cardDays: cardSessions.sessions,
    today,
  });
}

export function useGameProgress(today: string): {
  progress: GameProgress | null;
  dailyGoal: number;
  loadError: boolean;
} {
  const quiz = useQuizStore();
  const cards = useFlashcardStatsStore();
  const quizSessions = useSessionStore();
  const cardSessions = useFlashcardSessionStore();
  const game = useGameStore();
  const stores = [quiz, cards, quizSessions, cardSessions, game];
  const ready = stores.every(store => store.loaded);

  useEffect(loadGameProgress, []);

  const progress = useMemo(
    () => (ready
      ? buildGameProgress({
        quizCorrect: quiz.totalCorrect,
        cardCorrect: cards.totalCorrect,
        quizDays: quizSessions.sessions,
        cardDays: cardSessions.sessions,
        today,
      })
      : null),
    [ready, quiz.totalCorrect, cards.totalCorrect, quizSessions.sessions, cardSessions.sessions, today],
  );

  return {
    progress,
    dailyGoal: game.dailyGoal,
    loadError: stores.some(store => store.loadError && !store.loaded),
  };
}

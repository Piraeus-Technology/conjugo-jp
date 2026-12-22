import React from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Share,
} from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import FeedbackScreen from '../screens/FeedbackScreen';

const mockNavigate = jest.fn();
let mockGameLoaded = true;
const mockTipJar = jest.fn();
const mockClearFavorites = jest.fn();
const mockClearHistory = jest.fn();
const mockResetQuizStats = jest.fn();
const mockClearQuizSessions = jest.fn();
const mockResetFlashcardStats = jest.fn();
const mockClearFlashcardSessions = jest.fn();
const mockResetWeights = jest.fn();
const mockResetPracticeSettings = jest.fn();
const mockResetMastery = jest.fn();
const mockResetGame = jest.fn();
const mockSetDailyGoal = jest.fn();
let mockDailyGoal = 20;
const mockSyncScore = jest.fn();

jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');
jest.mock('expo-constants', () => ({ expoConfig: { version: '1.2.0' } }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ navigate: mockNavigate }),
}));
jest.mock('../utils/tipJar', () => ({
  useTipJar: () => mockTipJar(),
}));
jest.mock('../store/themeStore', () => {
  const state = {
    isDark: false,
    autoTTS: false,
    toggleTheme: jest.fn(),
    toggleAutoTTS: jest.fn(),
  };
  return {
    useThemeStore: (selector?: (value: typeof state) => unknown) =>
      selector ? selector(state) : state,
  };
});
jest.mock('../store/favoritesStore', () => ({
  useFavoritesStore: (selector: (value: { clearFavorites: () => Promise<boolean> }) => unknown) =>
    selector({ clearFavorites: () => mockClearFavorites() }),
}));
jest.mock('../store/historyStore', () => ({
  useHistoryStore: (selector: (value: { clearHistory: () => Promise<boolean> }) => unknown) =>
    selector({ clearHistory: () => mockClearHistory() }),
}));
jest.mock('../store/quizStore', () => ({
  useQuizStore: (selector: (value: { resetStats: () => Promise<boolean> }) => unknown) =>
    selector({ resetStats: () => mockResetQuizStats() }),
}));
jest.mock('../store/sessionStore', () => ({
  useSessionStore: (selector: (value: { clearSessions: () => Promise<boolean> }) => unknown) =>
    selector({ clearSessions: () => mockClearQuizSessions() }),
}));
jest.mock('../store/flashcardStatsStore', () => ({
  useFlashcardStatsStore: (selector: (value: { resetStats: (keepEmptyTotal?: boolean) => Promise<boolean> }) => unknown) =>
    selector({ resetStats: (keepEmptyTotal) => mockResetFlashcardStats(keepEmptyTotal) }),
}));
jest.mock('../store/flashcardSessionStore', () => ({
  useFlashcardSessionStore: (selector: (value: { clearSessions: () => Promise<boolean> }) => unknown) =>
    selector({ clearSessions: () => mockClearFlashcardSessions() }),
}));
jest.mock('../store/spacedRepStore', () => ({
  useSpacedRepStore: (selector: (value: { resetWeights: () => Promise<boolean> }) => unknown) =>
    selector({ resetWeights: () => mockResetWeights() }),
}));
jest.mock('../store/leaderboardStore', () => ({
  useLeaderboardStore: { getState: () => ({ prepareScoreReset: async () => true, syncScore: mockSyncScore }) },
}));
jest.mock('../store/practiceSettingsStore', () => ({
  usePracticeSettingsStore: (selector: (value: { resetPracticeSettings: () => Promise<boolean> }) => unknown) =>
    selector({ resetPracticeSettings: () => mockResetPracticeSettings() }),
}));

jest.mock('../store/masteryStore', () => ({
  useMasteryStore: (selector: (value: { resetMastery: () => Promise<boolean> }) => unknown) =>
    selector({ resetMastery: () => mockResetMastery() }),
}));
jest.mock('../store/gameStore', () => ({
  useGameStore: (selector: (value: object) => unknown) => selector({
    loaded: mockGameLoaded,
    dailyGoal: mockDailyGoal,
    setDailyGoal: (goal: number) => mockSetDailyGoal(goal),
    resetGame: () => mockResetGame(),
  }),
}));

describe('FeedbackScreen', () => {
  const originalPlatform = Platform.OS;
  const resetActions = [
    mockClearFavorites,
    mockClearHistory,
    mockResetQuizStats,
    mockClearQuizSessions,
    mockResetFlashcardStats,
    mockClearFlashcardSessions,
    mockResetWeights,
    mockResetPracticeSettings,
    mockResetMastery,
    mockResetGame,
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockGameLoaded = true;
    mockDailyGoal = 20;
    mockTipJar.mockReturnValue({ products: [], loading: false, unavailable: false, unsupported: false, tip: jest.fn() });
    resetActions.forEach(reset => reset.mockResolvedValue(true));
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
  });

  it('uses Android store wording and falls back to the Play web listing', async () => {
    const openUrl = jest.spyOn(Linking, 'openURL')
      .mockRejectedValueOnce(new Error('No market handler'))
      .mockResolvedValueOnce(undefined);
    const screen = render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Rate ConjuGo JP on Google Play'));

    await waitFor(() => expect(openUrl).toHaveBeenNthCalledWith(
      2,
      'https://play.google.com/store/apps/details?id=com.piraeus.conjugojp',
    ));
    expect(screen.getByText('Rate us on Google Play')).toBeTruthy();
  });

  it('names Google Play when both Android store links fail', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('No store handler'));
    const alert = jest.spyOn(Alert, 'alert');
    const screen = render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Rate ConjuGo JP on Google Play'));

    await waitFor(() => expect(alert).toHaveBeenCalledWith(
      'Google Play Unavailable',
      'Could not open the Google Play listing.',
    ));
  });

  it('shares a tappable platform store link and derives the app version', () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const screen = render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Share ConjuGo JP'));

    expect(share).toHaveBeenCalledWith({
      message: expect.stringContaining('https://play.google.com/store/apps/details?id=com.piraeus.conjugojp'),
    });
    expect(screen.getByText('ConjuGo JP v1.2.0')).toBeTruthy();
  });

  it('shows feedback when Share or the privacy policy cannot be opened', async () => {
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('no share sheet'));
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
    const alert = jest.spyOn(Alert, 'alert');
    const screen = render(<FeedbackScreen />);
    await act(async () => fireEvent.press(screen.getByLabelText('Share ConjuGo JP')));
    expect(alert).toHaveBeenCalledWith('Sharing Unavailable', 'Could not open the share sheet.');
    await act(async () => fireEvent.press(screen.getByLabelText('Open privacy policy')));
    expect(alert).toHaveBeenCalledWith('Privacy Policy Unavailable', 'Could not open the privacy policy.');
  });

  it('marks the tip button busy and shows a spinner during the request', () => {
    mockTipJar.mockReturnValue({
      products: [{ id: 'conjugojp_tip_small', displayPrice: '$0.99' }], loading: true, tip: jest.fn(),
    });
    const screen = render(<FeedbackScreen />);
    expect(screen.getByRole('button', { name: 'Leave a $0.99 tip', busy: true })).toBeDisabled();
    expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy();
  });

  it('renders More without a keyboard-avoidance wrapper', () => {
    const screen = render(<FeedbackScreen />);
    expect(screen.UNSAFE_queryByType(KeyboardAvoidingView)).toBeNull();
  });

  it('opens Progress from More', () => {
    const screen = render(<FeedbackScreen />);
    fireEvent.press(screen.getByLabelText('Open progress'));
    expect(mockNavigate).toHaveBeenCalledWith('Progress');
  });

  it('leaves all goals unchecked until the setting is known', () => {
    mockGameLoaded = false;
    const screen = render(<FeedbackScreen />);
    for (const choice of screen.getAllByRole('radio')) expect(choice).not.toBeChecked();
  });

  it('shows the current daily goal and saves another choice', () => {
    const screen = render(<FeedbackScreen />);
    expect(screen.getByRole('radio', { name: '20 answers a day' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '50 answers a day' })).not.toBeChecked();
    fireEvent.press(screen.getByRole('radio', { name: '50 answers a day' }));
    expect(mockSetDailyGoal).toHaveBeenCalledWith(50);
  });

  it('saves a goal the learner types, and only a number from 1 to 999', () => {
    const screen = render(<FeedbackScreen />);
    fireEvent.press(screen.getByRole('radio', { name: 'Custom goal' }));
    const input = screen.getByLabelText('Answers a day, from 1 to 999');
    for (const text of ['', '0', '000']) {
      fireEvent.changeText(input, text);
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    }
    fireEvent.changeText(input, '3x5');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(mockSetDailyGoal).toHaveBeenCalledTimes(1);
    expect(mockSetDailyGoal).toHaveBeenCalledWith(35);
    expect(screen.queryByLabelText('Answers a day, from 1 to 999')).toBeNull();
  });

  it('shows a typed goal as the choice, opens it for editing, and leaves it alone on Cancel', () => {
    mockDailyGoal = 35;
    const screen = render(<FeedbackScreen />);
    expect(screen.getByText('Custom: 35')).toBeTruthy();
    fireEvent.press(screen.getByRole('radio', { name: 'Custom goal, 35 answers a day', checked: true }));
    expect(screen.getByLabelText('Answers a day, from 1 to 999').props.value).toBe('35');
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockSetDailyGoal).not.toHaveBeenCalled();
  });

  it('requires confirmation before clearing every category of learning data', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const screen = render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Reset all learning data'));
    const buttons = alert.mock.calls[0][2];
    const resetButton = buttons?.find(button => button.text === 'Reset');
    await act(async () => {
      await resetButton?.onPress?.();
    });

    for (const reset of resetActions) {
      expect(reset).toHaveBeenCalledTimes(1);
    }
    expect(mockSyncScore).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenLastCalledWith('Learning data reset');
  });

  it('reports a partial reset without claiming full success', async () => {
    mockResetWeights.mockResolvedValue(false);
    const alert = jest.spyOn(Alert, 'alert');
    const screen = render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Reset all learning data'));
    const resetButton = alert.mock.calls[0][2]?.find(button => button.text === 'Reset');
    await act(async () => {
      await resetButton?.onPress?.();
    });

    expect(alert).toHaveBeenLastCalledWith(
      'Reset incomplete',
      expect.stringContaining('adaptive weights'),
    );
    expect(alert).not.toHaveBeenCalledWith('Learning data reset');
  });

  it('keeps an explicit zero for flashcard lifetime stats if the daily reset fails', async () => {
    mockClearFlashcardSessions.mockResolvedValue(false);
    const alert = jest.spyOn(Alert, 'alert');
    const screen = render(<FeedbackScreen />);
    fireEvent.press(screen.getByLabelText('Reset all learning data'));
    await act(async () => { await alert.mock.calls[0][2]?.find(button => button.text === 'Reset')?.onPress?.(); });
    expect(mockResetFlashcardStats).toHaveBeenCalledWith(true);
    expect(alert).toHaveBeenLastCalledWith('Reset incomplete', expect.stringContaining('flashcard sessions'));
  });

  it('distinguishes a total reset failure from partial failure', async () => {
    resetActions.forEach(reset => reset.mockResolvedValue(false));
    const alert = jest.spyOn(Alert, 'alert');
    const screen = render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Reset all learning data'));
    const resetButton = alert.mock.calls[0][2]?.find(button => button.text === 'Reset');
    await act(async () => {
      await resetButton?.onPress?.();
    });

    expect(alert).toHaveBeenLastCalledWith(
      'Reset failed',
      expect.stringContaining('No learning data was cleared'),
    );
    expect(alert).not.toHaveBeenCalledWith('Learning data reset');
  });
});

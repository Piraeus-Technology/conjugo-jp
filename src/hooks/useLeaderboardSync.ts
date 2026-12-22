import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useLeaderboardStore } from '../store/leaderboardStore';

/** Send the week's points when the player changes screens or leaves the app. */
export function useLeaderboardSync(): () => void {
  const loadLeaderboard = useLeaderboardStore(state => state.loadLeaderboard);
  const syncScore = useLeaderboardStore(state => state.syncScore);

  useEffect(() => {
    void loadLeaderboard();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') void syncScore();
    });
    return () => subscription.remove();
  }, [loadLeaderboard, syncScore]);

  return syncScore;
}

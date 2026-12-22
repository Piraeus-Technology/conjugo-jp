import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { getTodayKey } from '../utils/dayKey';

export function useTodayKey(): string {
  const navigation = useNavigation();
  const [, setDay] = useState(getTodayKey);

  useEffect(() => {
    const refresh = () => setDay(getTodayKey());
    // Also catch midnight while a screen stays open.
    const timer = setInterval(refresh, 30000);
    const unsubscribe = navigation.addListener('focus', refresh);
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      unsubscribe();
      appState.remove();
    };
  }, [navigation]);

  return getTodayKey();
}

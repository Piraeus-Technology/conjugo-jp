import React, { useEffect, useCallback, useLayoutEffect, useState } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Platform, StatusBar, useColorScheme } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as SplashScreen from 'expo-splash-screen';

import HomeScreen from './src/screens/HomeScreen';
import ConjugationScreen from './src/screens/ConjugationScreen';
import AdjectiveScreen from './src/screens/AdjectiveScreen';
import FeedbackScreen from './src/screens/FeedbackScreen';
import FlashcardScreen from './src/screens/FlashcardScreen';
import QuizScreen from './src/screens/QuizScreen';
import StatsScreen from './src/screens/StatsScreen';
import FlashcardStatsScreen from './src/screens/FlashcardStatsScreen';
import PracticeSettingsScreen from './src/screens/PracticeSettingsScreen';
import ProgressScreen from './src/screens/ProgressScreen';
import GameBanner from './src/components/GameBanner';
import SpeechIndicator from './src/components/SpeechIndicator';
import AppErrorBoundary from './src/components/AppErrorBoundary';
import { useThemeStore } from './src/store/themeStore';
import { usePracticeSettingsStore } from './src/store/practiceSettingsStore';
import { useGameStore } from './src/store/gameStore';
import { useMasteryStore } from './src/store/masteryStore';
import { useLeaderboardSync } from './src/hooks/useLeaderboardSync';
import { useColors, fonts } from './src/utils/theme';
import { TipJarProvider } from './src/utils/tipJar';
import type {
  FlashcardStackParamList,
  MoreStackParamList,
  QuizStackParamList,
  SearchStackParamList,
} from './src/types/navigation';

SplashScreen.preventAutoHideAsync();

const SearchStack = createNativeStackNavigator<SearchStackParamList>();
const QuizStack = createNativeStackNavigator<QuizStackParamList>();
const FlashcardStack = createNativeStackNavigator<FlashcardStackParamList>();
const MoreStack = createNativeStackNavigator<MoreStackParamList>();
const Tab = createBottomTabNavigator();

function useStackStatusBarStyle() {
  const isDark = useThemeStore(state => state.isDark);
  return Platform.OS === 'ios' ? (isDark ? 'light' : 'dark') : undefined;
}

function SearchStackScreen() {
  const colors = useColors();
  const statusBarStyle = useStackStatusBarStyle();

  return (
    <SearchStack.Navigator
      id="SearchStack"
      screenOptions={{
        statusBarStyle,
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primaryText,
        headerTitleStyle: {
          fontWeight: fonts.weights.semibold,
          color: colors.textPrimary,
        },
        headerTitleAlign: 'center' as const,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <SearchStack.Screen
        name="SearchHome"
        component={HomeScreen}
        options={{
          title: 'Search',
        }}
      />
      <SearchStack.Screen
        name="Conjugation"
        component={ConjugationScreen}
        options={({ route }: { route: RouteProp<SearchStackParamList, 'Conjugation'> }) => ({
          title: route.params.verb,
        })}
      />
      <SearchStack.Screen
        name="Adjective"
        component={AdjectiveScreen}
        options={({ route }: { route: RouteProp<SearchStackParamList, 'Adjective'> }) => ({
          title: route.params.word,
        })}
      />
    </SearchStack.Navigator>
  );
}

function QuizStackScreen() {
  const colors = useColors();
  const statusBarStyle = useStackStatusBarStyle();
  return (
    <QuizStack.Navigator
      id="QuizStack"
      screenOptions={{
        statusBarStyle,
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primaryText,
        headerTitleStyle: { fontWeight: fonts.weights.semibold, color: colors.textPrimary },
        headerTitleAlign: 'center' as const,
        headerShadowVisible: false,
      }}
    >
      <QuizStack.Screen name="QuizMain" component={QuizScreen} options={{ title: 'Quiz' }} />
      <QuizStack.Screen name="Progress" component={ProgressScreen} options={{ title: 'Progress' }} />
      <QuizStack.Screen
        name="PracticeSettings"
        component={PracticeSettingsScreen}
        options={{ title: 'Settings', presentation: 'modal' }}
      />
    </QuizStack.Navigator>
  );
}

function FlashcardStackScreen() {
  const colors = useColors();
  const statusBarStyle = useStackStatusBarStyle();
  return (
    <FlashcardStack.Navigator
      id="FlashcardStack"
      screenOptions={{
        statusBarStyle,
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primaryText,
        headerTitleStyle: { fontWeight: fonts.weights.semibold, color: colors.textPrimary },
        headerTitleAlign: 'center' as const,
        headerShadowVisible: false,
      }}
    >
      <FlashcardStack.Screen name="FlashcardMain" component={FlashcardScreen} options={{ title: 'Flashcards' }} />
      <FlashcardStack.Screen name="Progress" component={ProgressScreen} options={{ title: 'Progress' }} />
      <FlashcardStack.Screen
        name="PracticeSettings"
        component={PracticeSettingsScreen}
        options={{ title: 'Settings', presentation: 'modal' }}
      />
    </FlashcardStack.Navigator>
  );
}

function MoreStackScreen() {
  const colors = useColors();
  const statusBarStyle = useStackStatusBarStyle();
  return (
    <MoreStack.Navigator
      id="MoreStack"
      screenOptions={{
        statusBarStyle,
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primaryText,
        headerTitleStyle: { fontWeight: fonts.weights.semibold, color: colors.textPrimary },
        headerTitleAlign: 'center' as const,
        headerShadowVisible: false,
      }}
    >
      <MoreStack.Screen name="MoreMain" component={FeedbackScreen} options={{ title: 'More' }} />
      <MoreStack.Screen name="Progress" component={ProgressScreen} options={{ title: 'Progress' }} />
      <MoreStack.Screen name="Stats" component={StatsScreen} options={{ title: 'Quiz Stats' }} />
      <MoreStack.Screen name="FlashcardStats" component={FlashcardStatsScreen} options={{ title: 'Flashcard Stats' }} />
    </MoreStack.Navigator>
  );
}

export default function App() {
  const { isDark, loaded, loadTheme, syncSystemTheme } = useThemeStore();
  const systemScheme = useColorScheme();
  const colors = useColors();
  const [preferencesReady, setPreferencesReady] = useState(false);
  const syncLeaderboard = useLeaderboardSync();

  useLayoutEffect(() => {
    syncSystemTheme(systemScheme === 'dark');
  }, [systemScheme, syncSystemTheme]);

  useEffect(() => {
    void Promise.all([
      loadTheme(),
      usePracticeSettingsStore.getState().loadPracticeSettings(),
      useGameStore.getState().loadGame(),
      // Start loading mastery here. Grading also handles a failed first read.
      useMasteryStore.getState().loadMastery(),
    ]).then(() => setPreferencesReady(true));
  }, []);

  const onLayoutRootView = useCallback(async () => {
    if (loaded) {
      await SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded || !preferencesReady) return null;

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme : DefaultTheme).colors,
      background: colors.bg,
      card: colors.bg,
      text: colors.textPrimary,
      primary: colors.primary,
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }} onLayout={onLayoutRootView}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AppErrorBoundary>
      {Platform.OS !== 'ios' && <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />}
      <TipJarProvider>
      <NavigationContainer theme={navTheme} onStateChange={syncLeaderboard}>
        <Tab.Navigator
          id="MainTabs"
          screenOptions={{
            tabBarActiveTintColor: colors.tabActive,
            tabBarInactiveTintColor: colors.textMuted,
            tabBarStyle: {
              backgroundColor: colors.bg,
              borderTopColor: colors.divider,
            },
            tabBarLabelStyle: {
              fontSize: 11,
              fontWeight: fonts.weights.medium,
            },
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.primaryText,
            headerTitleStyle: {
              fontWeight: fonts.weights.semibold,
              color: colors.textPrimary,
            },
            headerTitleAlign: 'center' as const,
            headerShadowVisible: false,
          }}
        >
          <Tab.Screen
            name="Search"
            component={SearchStackScreen}
            options={{
              headerShown: false,
              tabBarLabel: 'Search',
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="search" size={size} color={color} />
              ),
            }}
          />
          <Tab.Screen
            name="Quiz"
            component={QuizStackScreen}
            options={{
              headerShown: false,
              tabBarLabel: 'Quiz',
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="school" size={size} color={color} />
              ),
            }}
          />
          <Tab.Screen
            name="Flashcards"
            component={FlashcardStackScreen}
            options={{
              headerShown: false,
              tabBarLabel: 'Cards',
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="layers" size={size} color={color} />
              ),
            }}
          />
          <Tab.Screen
            name="More"
            component={MoreStackScreen}
            options={{
              headerShown: false,
              tabBarLabel: 'More',
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="ellipsis-horizontal" size={size} color={color} />
              ),
            }}
          />
        </Tab.Navigator>
      </NavigationContainer>
      </TipJarProvider>
      <SpeechIndicator />
      <GameBanner />
      </AppErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

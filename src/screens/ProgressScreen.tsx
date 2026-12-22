import React, { useEffect, useMemo } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Leaderboard from '../components/Leaderboard';
import ProgressBar from '../components/ProgressBar';
import verbs from '../data/verbs.json';
import { loadGameProgress, useGameProgress } from '../hooks/useGameProgress';
import { useTodayKey } from '../hooks/useTodayKey';
import { allLevels } from '../store/practiceSettingsStore';
import { useMasteryStore } from '../store/masteryStore';
import { adjectiveKey, adjectiveList } from '../utils/adjectives';
import type { JLPTLevel, VerbData } from '../utils/conjugate';
import { CARD_POINTS, QUIZ_POINTS, RANKS, formatPoints } from '../utils/game';
import { MAX_STARS, MIN_FORM_ANSWERS } from '../utils/mastery';
import { pairList } from '../utils/pairs';
import { formKeyLabel } from '../utils/practiceItems';
import { RANK_IMAGES } from '../utils/rankImages';
import { getAccuracyPercent } from '../utils/statsMath';
import { fonts, radius, spacing, useColors } from '../utils/theme';

interface WordSet {
  label: string;
  keys: string[];
}

function byLevel(entries: { key: string; level: JLPTLevel }[]): WordSet[] {
  return allLevels.map(level => ({
    label: level,
    keys: entries.filter(entry => entry.level === level).map(entry => entry.key),
  }));
}

const wordSets: { title: string; sets: WordSet[] }[] = [
  {
    title: 'Verbs',
    sets: byLevel(Object.entries(verbs as Record<string, VerbData>).map(([key, data]) => ({ key, level: data.jlpt }))),
  },
  {
    title: 'Adjectives and だ/です',
    sets: byLevel(adjectiveList.map(([word, data]) => ({ key: adjectiveKey(word), level: data.jlpt }))),
  },
  {
    title: 'Transitive and intransitive pairs',
    sets: [{ label: 'All', keys: pairList.map(([key]) => key) }],
  },
];

export default function ProgressScreen() {
  const colors = useColors();
  const today = useTodayKey();
  const { progress, dailyGoal, loadError } = useGameProgress(today);
  const {
    words, forms, loaded: masteryLoaded, loadError: masteryLoadError, loadMastery,
  } = useMasteryStore();

  useEffect(() => { void loadMastery(); }, [loadMastery]);

  const mastery = useMemo(() => wordSets.map(({ title, sets }) => ({
    title,
    rows: sets.map(({ label, keys }) => ({
      label,
      total: keys.length,
      mastered: keys.filter(key => words[key] === MAX_STARS).length,
    })),
  })), [words]);

  // Weakest first: the top of the list is what to practice next.
  const formRows = useMemo(() => Object.entries(forms)
    .flatMap(([key, { correct, total }]) => {
      const label = formKeyLabel(key);
      const accuracy = getAccuracyPercent(correct, total);
      if (!label || accuracy === null || total < MIN_FORM_ANSWERS) return [];
      const kind = key.startsWith('adj:') ? 'adjectives' : 'verbs';
      return [{ key, label: `${label.ja} ${label.en}`, kind, accuracy }];
    })
    .sort((a, b) => a.accuracy - b.accuracy), [forms]);

  if (loadError || (masteryLoadError && !masteryLoaded)) return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={styles.status}>
      <Text style={[styles.statusText, { color: colors.textMuted }]}>Could not load your progress.</Text>
      <TouchableOpacity
        style={[styles.retryButton, { backgroundColor: colors.primary }]}
        onPress={() => {
          loadGameProgress();
          void loadMastery();
        }}
        accessibilityRole="button"
        accessibilityLabel="Retry loading progress"
      >
        <Text style={styles.retryButtonText}>Retry</Text>
      </TouchableOpacity>
      <Leaderboard weekPoints={null} today={today} />
    </ScrollView>
  );

  if (!progress || !masteryLoaded) return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={styles.status}>
      <Text style={[styles.statusText, { color: colors.textMuted }]}>Loading progress…</Text>
      <Leaderboard weekPoints={null} today={today} />
    </ScrollView>
  );

  const rank = RANKS[progress.rankIndex];
  const { nextRank } = progress;
  const sectionTitle = (title: string) => (
    <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">{title}</Text>
  );
  const stat = (value: string, label: string) => (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.statValue, { color: colors.primaryText }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
    >
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <View
          accessible
          accessibilityLabel={`Rank ${rank.meaning}. ${formatPoints(progress.points)} points. ${nextRank
            ? `${formatPoints(progress.pointsToNextRank)} points to ${nextRank.meaning}`
            : 'Top rank'}`}
        >
          <Image source={RANK_IMAGES[progress.rankIndex]} style={styles.rankImage} />
          <Text style={[styles.rankName, { color: colors.primaryText }]}>{rank.name}</Text>
          <Text style={[styles.rankDetail, { color: colors.textSecondary }]}>
            {rank.meaning} ({rank.reading}){'\n'}{formatPoints(progress.points)} points
          </Text>
          <ProgressBar fraction={progress.rankFraction} height={10} />
          <Text style={[styles.rankDetail, styles.rankNext, { color: colors.textSecondary }]}>
            {nextRank ? `${formatPoints(progress.pointsToNextRank)} points to ${nextRank.name} (${nextRank.meaning})` : 'Top rank reached'}
          </Text>
        </View>
        <Text style={[styles.note, { color: colors.textMuted }]}>
          A right quiz answer is worth {QUIZ_POINTS} points and a flashcard you got is worth {CARD_POINTS}.
        </Text>
      </View>

      <View style={[styles.card, styles.stats, { backgroundColor: colors.card }]}>
        {stat(`${progress.streak}`, 'Day streak')}
        {stat(`${progress.answersToday}/${dailyGoal}`, 'Answers today')}
        {stat(formatPoints(progress.weekPoints), 'Points this week')}
        {stat(formatPoints(progress.lastWeekPoints), 'Points last week')}
      </View>

      <Leaderboard weekPoints={progress.weekPoints} today={today} />

      {sectionTitle('Mastered words')}
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <Text style={[styles.note, styles.firstNote, { color: colors.textMuted }]}>
          A right answer gives a word a star and a miss takes one back. At{' '}
          three stars the word is mastered.
        </Text>
        {mastery.map(({ title, rows }) => (
          <View key={title} style={styles.group}>
            <Text style={[styles.groupTitle, { color: colors.textPrimary }]}>{title}</Text>
            {rows.map(({ label, mastered, total }) => (
              <View
                key={label}
                style={styles.barRow}
                accessible
                accessibilityLabel={`${title}, ${label}: ${mastered} of ${total} mastered`}
              >
                <Text style={[styles.barLabel, { color: colors.textSecondary }]}>{label}</Text>
                <View style={styles.bar}>
                  <ProgressBar fraction={total > 0 ? mastered / total : 0} color={colors.successText} />
                </View>
                <Text style={[styles.barValue, { color: colors.textSecondary }]}>{mastered}/{total}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>

      {sectionTitle('Accuracy by form')}
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        {formRows.length === 0 ? (
          <Text style={[styles.note, styles.firstNote, { color: colors.textMuted }]}>
            A form appears here after {MIN_FORM_ANSWERS} answers. Answers from before version 1.7 are not counted.
          </Text>
        ) : formRows.map(({ key, label, kind, accuracy }) => (
          <View key={key} style={styles.formRow} accessible accessibilityLabel={`${label}, ${kind}: ${accuracy} percent`}>
            <View style={styles.formText}>
              <Text style={[styles.formLabel, { color: colors.textPrimary }]}>{label}</Text>
              <Text style={[styles.formKind, { color: colors.textMuted }]}>{kind}</Text>
            </View>
            <Text style={[styles.formValue, { color: colors.primaryText }]}>{accuracy}%</Text>
          </View>
        ))}
      </View>

      {sectionTitle('Ranks')}
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        {RANKS.map((item, index) => {
          const current = index === progress.rankIndex;
          const color = current ? colors.primaryText : index < progress.rankIndex ? colors.textPrimary : colors.textMuted;
          const weight = { fontWeight: current ? fonts.weights.bold : fonts.weights.regular };
          return (
            <View
              key={item.name}
              style={styles.ladderRow}
              accessible
              accessibilityLabel={`${item.meaning}, ${formatPoints(item.points)} points${current ? ', your rank' : ''}`}
            >
              <Image
                source={RANK_IMAGES[index]}
                style={[styles.ladderImage, index > progress.rankIndex && styles.ladderImageAhead]}
              />
              <View style={styles.ladderName}>
                <Text style={[styles.ladderText, weight, { color }]}>{item.name}</Text>
                <Text style={[styles.ladderMeaning, { color }]}>{item.meaning} ({item.reading})</Text>
              </View>
              <Text style={[styles.ladderText, weight, { color }]}>{formatPoints(item.points)}</Text>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  status: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  statusText: { fontSize: fonts.sizes.md, textAlign: 'center' },
  retryButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    marginTop: spacing.md,
  },
  retryButtonText: { color: '#fff', fontSize: fonts.sizes.md, fontWeight: fonts.weights.semibold },
  content: { padding: spacing.lg, paddingBottom: 40 },
  card: {
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: fonts.sizes.sm,
    fontWeight: fonts.weights.semibold,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  rankImage: { width: 120, height: 120, alignSelf: 'center', marginBottom: spacing.sm },
  rankName: { fontSize: fonts.sizes.hero, fontWeight: fonts.weights.bold, textAlign: 'center' },
  rankDetail: { fontSize: fonts.sizes.md, textAlign: 'center', marginBottom: spacing.md },
  rankNext: { marginTop: spacing.sm, marginBottom: 0 },
  note: { fontSize: fonts.sizes.sm, lineHeight: 20, marginTop: spacing.md },
  firstNote: { marginTop: 0 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: spacing.md },
  stat: { alignItems: 'center', flexBasis: '45%' },
  statValue: { fontSize: fonts.sizes.lg, fontWeight: fonts.weights.bold },
  statLabel: { textAlign: 'center', fontSize: fonts.sizes.xs, marginTop: 2 },
  group: { marginTop: spacing.md },
  groupTitle: { fontSize: fonts.sizes.md, fontWeight: fonts.weights.semibold, marginBottom: spacing.xs },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  barLabel: { fontSize: fonts.sizes.sm, minWidth: 28 },
  bar: { flex: 1 },
  barValue: { fontSize: fonts.sizes.sm, minWidth: 56, textAlign: 'right' },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  formText: { flex: 1 },
  formLabel: { fontSize: fonts.sizes.md },
  formKind: { fontSize: fonts.sizes.xs },
  formValue: { fontSize: fonts.sizes.md, fontWeight: fonts.weights.semibold },
  ladderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  ladderText: { fontSize: fonts.sizes.md },
  ladderImage: { width: 44, height: 44 },
  ladderImageAhead: { opacity: 0.4 },
  ladderName: { flex: 1 },
  ladderMeaning: { fontSize: fonts.sizes.sm },
});

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { isLeaderboardConfigured } from '../lib/firebaseConfig';
import { useLeaderboardStore } from '../store/leaderboardStore';
import { formatPoints, weekStartKey } from '../utils/game';
import { BOARD_SIZE, SHORT_BOARD, MAX_COUNTED_AHEAD, boardPoints, boardPosition } from '../utils/leaderboard';
import { formatNickname, randomNickname } from '../utils/nickname';
import { fonts, radius, spacing, useColors } from '../utils/theme';

const LOST_ID = "This phone's leaderboard ID was lost, so you are no longer on the leaderboard. A name you already had on this week's board stays there until the week ends.";
const RETRY_MS = 30000;

/** This week's leaderboard. Contacts the server only for a player who joined. */
export default function Leaderboard({ weekPoints, today }: { weekPoints: number | null; today: string }) {
  const colors = useColors();
  const focused = useIsFocused();
  const {
    player, sent, loaded, lostId, board, boardError, scoreError,
    loadLeaderboard, joinLeaderboard, leaveLeaderboard, syncScore, refreshBoard,
  } = useLeaderboardStore();
  const [name, setName] = useState(() => randomNickname());
  const [busy, setBusy] = useState(false);
  const [joinFailed, setJoinFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const failed = boardError || scoreError;
  const joined = player !== null;
  const week = weekStartKey(today);
  const points = boardPoints(weekPoints ?? 0, today);
  const upToDate = points === (sent?.week === week ? sent.points : 0);

  const updating = useRef<string | null>(null);
  const requestKey = week + (showAll ? '/all' : '/short');
  const foreground = useRef(AppState.currentState !== 'background');
  const update = useCallback(async (force = false) => {
    if (updating.current === requestKey || weekPoints === null || !foreground.current) return;
    updating.current = requestKey;
    try {
      await syncScore();
      if (updating.current !== requestKey) return;
      await refreshBoard(force, showAll);
      // A background sync may have completed during the list or count.
      const state = useLeaderboardStore.getState();
      if (state.sent && state.board?.confirmed !== state.sent && !state.boardError) {
        await refreshBoard(false, showAll);
      }
    } finally {
      if (updating.current === requestKey) updating.current = null;
    }
  }, [syncScore, refreshBoard, weekPoints, showAll, requestKey]);

  useEffect(() => { void loadLeaderboard(); }, [loadLeaderboard]);
  useEffect(() => {
    if (focused && joined) void update();
  }, [focused, joined, week, update]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      foreground.current = state === 'active';
      if (foreground.current && focused && joined) void update(true);
    });
    return () => subscription.remove();
  }, [focused, joined, update]);
  useEffect(() => {
    if (focused && joined && sent && !updating.current && foreground.current && weekPoints !== null) {
      void refreshBoard(false, showAll);
    }
  }, [focused, joined, sent, refreshBoard, showAll, weekPoints]);
  // Points earned right after an update have to wait for the next one.
  useEffect(() => {
    if (!focused || !joined || (upToDate && !scoreError)) return;
    const timer = setInterval(() => { void update(); }, RETRY_MS);
    return () => clearInterval(timer);
  }, [focused, joined, upToDate, scoreError, update]);

  if (!isLeaderboardConfigured || !loaded || (weekPoints === null && !joined && !lostId)) return null;

  const join = async () => {
    setBusy(true);
    setJoinFailed(!(await joinLeaderboard(name)));
    setBusy(false);
  };

  const confirmLeave = () => Alert.alert(
    'Leave the leaderboard?',
    'Your name and points are deleted from the board. Your points, rank and stars stay on this phone.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          const left = await leaveLeaderboard();
          setBusy(false);
          if (left) {
            setName(randomNickname());
            setShowAll(false);
          } else if (!useLeaderboardStore.getState().lostId) {
            Alert.alert('Could not leave', 'Check your internet connection and try again.');
          }
        },
      },
    ],
  );

  const button = (label: string, onPress: () => void, filled = false) => (
    <TouchableOpacity
      style={[styles.button, filled && { backgroundColor: colors.primary }, busy && styles.busy]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: busy }}
    >
      <Text style={[styles.buttonText, { color: filled ? '#fff' : colors.primaryText }]}>{label}</Text>
    </TouchableOpacity>
  );

  const renderRow = (position: string, label: string, rowPoints: number, own: boolean, key: string) => (
    <View
      key={key}
      style={[styles.row, own && { backgroundColor: colors.pillBg }]}
      accessible
      accessibilityLabel={`${position}. ${label}${own ? ', you' : ''}, ${formatPoints(rowPoints)} points`}
    >
      <Text style={[styles.position, { color: colors.textSecondary }]}>{position}</Text>
      <Text style={[styles.name, own && styles.own, { color: own ? colors.primaryText : colors.textPrimary }]}>
        {label}{own ? ' (you)' : ''}
      </Text>
      <Text style={[styles.points, own && styles.own, { color: own ? colors.primaryText : colors.textSecondary }]}>
        {formatPoints(rowPoints)}
      </Text>
    </View>
  );

  const renderBoard = () => {
    if (!player) return (
      <>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Compare your points this week with other learners. Your name on the board would be:
        </Text>
        {lostId && <Text style={[styles.note, { color: colors.errorText }]}>{LOST_ID}</Text>}
        <Text style={[styles.newName, { color: colors.textPrimary }]}>{formatNickname(name)}</Text>
        {button('Pick another name', () => setName(randomNickname()))}
        <Text style={[styles.note, { color: colors.textMuted }]}>
          Joining sends this name, your points for the week and a random ID to the leaderboard. Your practice
          history stays on this phone. You can leave at any time, which deletes your name and points.
        </Text>
        {joinFailed && (
          <Text style={[styles.note, { color: colors.errorText }]} accessibilityLiveRegion="polite">
            Could not join. Check your internet connection and try again.
          </Text>
        )}
        {button(busy ? 'Joining…' : 'Join the leaderboard', () => { void join(); }, true)}
      </>
    );

    if (weekPoints === null) return button('Leave the leaderboard', confirmLeave);
    const current = board?.week === week && board.confirmed === sent ? board : null;
    const visible = current?.rows.slice(0, showAll ? undefined : SHORT_BOARD) ?? [];
    const ownRowVisible = visible.some(row => row.uid === player.uid);
    return (
      <>
        {failed && (
          <>
            <Text style={[styles.note, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
              Could not reach the leaderboard. Check your internet connection and the date on this phone. Your
              points are safe.
            </Text>
            {button('Try again', () => { void update(true); })}
          </>
        )}
        {!current && !failed && (
          <Text style={[styles.note, { color: colors.textMuted }]}>Loading the leaderboard…</Text>
        )}
        {!failed && current?.rows.length === 0 && (
          <Text style={[styles.note, { color: colors.textSecondary }]}>Nobody has points yet this week.</Text>
        )}
        {current && visible.map(row => renderRow(
          `${boardPosition(current.rows, row.points)}`, formatNickname(row.name), row.points, row.uid === player.uid, row.uid,
        ))}
        {current?.position != null && sent && !ownRowVisible && renderRow(
          current.position > MAX_COUNTED_AHEAD ? `${MAX_COUNTED_AHEAD}+` : `${current.position}`,
          formatNickname(player.name), sent.points, true, 'own',
        )}
        {current && (current.rows.length > SHORT_BOARD || (!current.expanded && current.rows.length === SHORT_BOARD)) && button(
          showAll ? `Show the top ${SHORT_BOARD}` : `Show the top ${BOARD_SIZE}`, () => setShowAll(value => !value),
        )}
        <Text style={[styles.note, { color: colors.textMuted }]}>
          {points === 0
            ? `You are ${formatNickname(player.name)}. Get an answer right to appear on this week's board.`
            : 'A new board starts every Monday.'}
        </Text>
        {button('Leave the leaderboard', confirmLeave)}
      </>
    );
  };

  return (
    <>
      <Text style={[styles.title, { color: colors.textSecondary }]} accessibilityRole="header">
        This week’s leaderboard
      </Text>
      <View style={[styles.card, { backgroundColor: colors.card }]}>{renderBoard()}</View>
    </>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fonts.sizes.sm,
    fontWeight: fonts.weights.semibold,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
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
  note: { fontSize: fonts.sizes.sm, lineHeight: 20, marginVertical: spacing.xs },
  newName: {
    fontSize: fonts.sizes.lg,
    fontWeight: fonts.weights.bold,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  button: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.xs,
  },
  busy: { opacity: 0.6 },
  buttonText: { fontSize: fonts.sizes.md, fontWeight: fonts.weights.semibold, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  position: { fontSize: fonts.sizes.sm, minWidth: 32 },
  name: { flex: 1, fontSize: fonts.sizes.md },
  points: { fontSize: fonts.sizes.md },
  own: { fontWeight: fonts.weights.bold },
});

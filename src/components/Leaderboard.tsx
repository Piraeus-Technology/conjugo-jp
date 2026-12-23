import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { isLeaderboardConfigured } from '../lib/firebaseConfig';
import { useLeaderboardStore } from '../store/leaderboardStore';
import { formatPoints, weekStartKey } from '../utils/game';
import { BOARD_SIZE, SHORT_BOARD, MAX_COUNTED_AHEAD, boardPoints, boardPosition } from '../utils/leaderboard';
import { formatNickname, randomNickname } from '../utils/nickname';
import { fonts, radius, spacing, useColors } from '../utils/theme';

const JOIN_ERROR = 'Could not join. Check your internet connection and the free space on this phone, then try again.';
const BOARD_ERROR = 'Could not reach the leaderboard. Check your internet connection and the date on this phone. Your points are safe.';
const announce = (message: string) => AccessibilityInfo.announceForAccessibility?.(message);
const LOST_ID = "This phone's leaderboard ID was lost, so you are no longer on the leaderboard. A name you already had on this week's board stays there until the week ends.";
const RETRY_MS = 30000;

function BoardButton({ label, onPress, filled, busy }: {
  label: string; onPress: () => void; filled?: boolean; busy: boolean;
}) {
  const colors = useColors();
  return (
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
}

/** This week's leaderboard. Contacts the server only for a player who joined. */
export default function Leaderboard({ weekPoints, today }: { weekPoints: number | null; today: string }) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.3;
  const focused = useIsFocused();
  const {
    player, sent, loaded, lostId, board, boardError, scoreError,
    loadLeaderboard, joinLeaderboard, leaveLeaderboard, syncScore, refreshBoard,
  } = useLeaderboardStore();
  const [name, setName] = useState(() => randomNickname());
  const [action, setAction] = useState<'join' | 'leave' | null>(null);
  const busy = action !== null;
  const [joinFailed, setJoinFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  if (!focused && showAll) setShowAll(false);

  const failed = boardError || scoreError;
  const joined = player !== null;
  const week = weekStartKey(today);
  const points = boardPoints(weekPoints ?? 0, today);
  const upToDate = points === (sent?.week === week ? sent.points : 0);

  const notice = lostId ? LOST_ID : joined && failed ? BOARD_ERROR : null;
  const announced = useRef<string | null>(null);
  useEffect(() => {
    if (focused && notice && announced.current !== notice) announce(notice);
    if (focused || !notice) announced.current = notice;
    if (!focused && announced.current === LOST_ID) useLeaderboardStore.setState({ lostId: false });
  }, [focused, notice]);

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
      if (foreground.current && focused && joined) void update();
    });
    return () => subscription.remove();
  }, [focused, joined, update]);
  useEffect(() => useLeaderboardStore.subscribe((state, previous) => {
    if (focused && state.sent && state.sent !== previous.sent && !updating.current &&
        foreground.current && weekPoints !== null) {
      void refreshBoard(false, showAll);
    }
  }), [focused, refreshBoard, showAll, weekPoints]);
  // Points earned right after an update have to wait for the next one.
  useEffect(() => {
    if (!focused || !joined || (upToDate && !scoreError)) return;
    const timer = setInterval(() => { void update(); }, RETRY_MS);
    return () => clearInterval(timer);
  }, [focused, joined, upToDate, scoreError, update]);

  if (!isLeaderboardConfigured || !loaded || (weekPoints === null && !joined && !lostId)) return null;

  const join = async () => {
    setAction('join');
    const success = await joinLeaderboard(name);
    setJoinFailed(!success);
    if (!success) announce(JOIN_ERROR);
    setAction(null);
  };

  const confirmLeave = () => Alert.alert(
    'Leave the leaderboard?',
    'Your name and points are deleted from the board. Your points, rank and mastered words stay on this phone.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          setAction('leave');
          const left = await leaveLeaderboard();
          setAction(null);
          if (left) {
            setName(randomNickname());
            setShowAll(false);
          } else if (!useLeaderboardStore.getState().lostId) {
            Alert.alert('Could not leave yet',
              'Your name may still be on the board. Check your internet connection and the free space on this phone, then try again.');
          }
        },
      },
    ],
  );

  const renderRow = (position: string, label: string, rowPoints: number, own: boolean, key: string) => (
    <View
      key={key}
      style={[styles.row, stacked && styles.stacked, own && { backgroundColor: colors.pillBg }]}
      accessible
      accessibilityLabel={`${position}. ${label}${own ? ', you' : ''}, ${formatPoints(rowPoints)} points`}
    >
      <Text numberOfLines={1} style={[styles.position, { color: colors.textSecondary }]}>{position}</Text>
      <Text style={[styles.name, stacked && styles.fullName, own && styles.own, { color: own ? colors.primaryText : colors.textPrimary }]}>
        {label}{own ? ' (you)' : ''}
      </Text>
      <Text numberOfLines={1} style={[styles.points, own && styles.own, { color: own ? colors.primaryText : colors.textSecondary }]}>
        {formatPoints(rowPoints)}
      </Text>
    </View>
  );

  let content;
  if (!player) {
    content = (
      <>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Compare your points this week with other learners. Your name on the board would be:
        </Text>
        {lostId && <Text style={[styles.note, { color: colors.errorText }]}>{LOST_ID}</Text>}
        <Text style={[styles.newName, { color: colors.textPrimary }]}>{formatNickname(name)}</Text>
        <BoardButton busy={busy} label="Pick another name" onPress={() => {
          const next = randomNickname();
          setName(next);
          announce(formatNickname(next));
        }} />
        <Text style={[styles.note, { color: colors.textMuted }]}>
          Joining puts this name and your points for the week on a board other learners can see. A random ID
          and the time of your last update are stored with them. Your practice history is not sent. Leaving
          deletes your name and points. If you delete the app without leaving first, they stay on the board
          until the week ends.
        </Text>
        {joinFailed && (
          <Text style={[styles.note, { color: colors.errorText }]}>
            {JOIN_ERROR}
          </Text>
        )}
        <BoardButton busy={busy} filled label={action === 'join' ? 'Joining…' : 'Join the leaderboard'} onPress={join} />
      </>
    );

  } else if (weekPoints === null) {
    content = <BoardButton busy={busy} label="Leave the leaderboard" onPress={confirmLeave} />;
  } else {
    const current = board?.week === week && board.confirmed === sent ? board : null;
    const visible = current?.rows.slice(0, showAll ? undefined : SHORT_BOARD) ?? [];
    const ownRowVisible = visible.some(row => row.uid === player.uid);
    content = (
      <>
        {failed && (
          <>
            <Text style={[styles.note, { color: colors.textSecondary }]}>
              {BOARD_ERROR}
            </Text>
            <BoardButton busy={busy} label="Try again" onPress={() => { void update(true); }} />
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
        {current && (current.rows.length > SHORT_BOARD || (!current.expanded && current.rows.length === SHORT_BOARD)) && (
          <BoardButton busy={busy} label={`Show the top ${showAll ? SHORT_BOARD : BOARD_SIZE}`}
            onPress={() => setShowAll(value => !value)} />
        )}
        <Text style={[styles.note, { color: colors.textMuted }]}>
          {points === 0
            ? `You are ${formatNickname(player.name)}. Get an answer right to appear on this week's board.`
            : 'A new board starts every Monday.'}
        </Text>
        <BoardButton busy={busy} label="Leave the leaderboard" onPress={confirmLeave} />
      </>
    );
  }

  return (
    <>
      <Text style={[styles.title, { color: colors.textSecondary }]} accessibilityRole="header">
        This week’s leaderboard
      </Text>
      <View style={[styles.card, { backgroundColor: colors.card }]}>{content}</View>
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
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    marginTop: spacing.xs,
  },
  busy: { opacity: 0.6 },
  buttonText: { fontSize: fonts.sizes.md, fontWeight: fonts.weights.semibold, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  stacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch', gap: spacing.xs },
  fullName: { flex: 0 },
  position: { fontSize: fonts.sizes.sm, minWidth: 32 },
  name: { flex: 1, minWidth: 110, fontSize: fonts.sizes.md },
  points: { fontSize: fonts.sizes.md },
  own: { fontWeight: fonts.weights.bold },
});

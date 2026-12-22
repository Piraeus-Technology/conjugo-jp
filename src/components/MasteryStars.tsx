import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useMasteryStore } from '../store/masteryStore';
import { MAX_STARS } from '../utils/mastery';
import { fonts, useColors } from '../utils/theme';

export function useWordStars(wordKey?: string) {
  return useMasteryStore(state => state.loaded && wordKey ? state.words[wordKey] ?? 0 : null);
}

export function masteryLabel(stars: number) {
  return `Mastery: ${stars} of ${MAX_STARS} stars`;
}

/** The stars a word holds right now, by spaced-repetition key. */
export default function MasteryStars({ wordKey }: { wordKey: string }) {
  const colors = useColors();
  const stars = useWordStars(wordKey);
  return (
    <Text
      style={[styles.stars, { color: colors.star }]}
      maxFontSizeMultiplier={1.6}
      accessible={stars !== null}
      accessibilityLabel={stars === null ? undefined : masteryLabel(stars)}
    >
      {stars === null ? '\u00a0' : '★'.repeat(stars) + '☆'.repeat(MAX_STARS - stars)}
    </Text>
  );
}

const styles = StyleSheet.create({
  stars: { fontSize: fonts.sizes.md, letterSpacing: 1, textAlign: 'center' },
});

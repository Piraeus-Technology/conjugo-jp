import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useMasteryStore } from '../store/masteryStore';
import { MAX_STARS } from '../utils/mastery';
import { fonts, useColors } from '../utils/theme';

/** The stars a word holds right now, by spaced-repetition key. */
export default function MasteryStars({ wordKey }: { wordKey: string }) {
  const colors = useColors();
  const stars = useMasteryStore(state => state.words[wordKey] ?? 0);
  return (
    <Text
      style={[styles.stars, { color: colors.star }]}
      maxFontSizeMultiplier={1.6}
      accessibilityLabel={`Mastery: ${stars} of ${MAX_STARS} stars`}
    >
      {'★'.repeat(stars) + '☆'.repeat(MAX_STARS - stars)}
    </Text>
  );
}

const styles = StyleSheet.create({
  stars: { fontSize: fonts.sizes.md, letterSpacing: 1, textAlign: 'center' },
});

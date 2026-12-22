import React from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, useColors } from '../utils/theme';

/** A plain bar. The text beside it carries the numbers, so it is hidden from screen readers. */
export default function ProgressBar({ fraction, color, height = 8 }: {
  fraction: number;
  color?: string;
  height?: number;
}) {
  const colors = useColors();
  const percent = Math.min(1, Math.max(0, fraction)) * 100;
  return (
    <View
      style={[styles.track, { height, backgroundColor: colors.progressTrack }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.fill, { width: `${percent}%`, backgroundColor: color ?? colors.primaryText }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
});

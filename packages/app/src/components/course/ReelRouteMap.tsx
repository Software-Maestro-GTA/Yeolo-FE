/**
 * @file ReelRouteMap.tsx
 * @description Resolves the day's static map to a local image for the native MP4 renderer.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import type { ItineraryDay } from '@yeolo/common';
import { Text } from '../common/Typography';
import { getCourseMapImageUrl } from '../../services/courseService';
import {
  isReadableReelMap,
  type ReelMapSnapshot,
} from '../../services/courseReelService';
import { APP_CONFIG } from '../../constants/config';
import { UI_STRINGS } from '../../constants/strings';
import { palette } from '../../theme/colors';

/** Reports pending, unavailable or locally cached map data for one itinerary day. */
export function ReelRouteMap({
  day,
  onReady,
  disabled,
}: {
  day: ItineraryDay;
  onReady: (map: ReelMapSnapshot | null | undefined) => void;
  disabled: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const url = getCourseMapImageUrl(day.mapImageUrl);
  useEffect(() => {
    setFailed(false);
    if (!url) {
      onReady(null);
      return;
    }
    onReady(undefined);
    let active = true;
    const fail = () => {
      if (!active) return;
      active = false;
      setFailed(true);
      onReady(null);
    };
    const timer = setTimeout(fail, APP_CONFIG.REEL.MAP_TIMEOUT_MS);
    async function prepareMap(source: string) {
      // Reuse the course detail cache. Only the image library owns this temporary file.
      let path = await Image.getCachePathAsync(source);
      if (!active) return;
      if (!path && (await Image.prefetch(source, 'disk'))) {
        path = await Image.getCachePathAsync(source);
      }
      if (!active) return;
      if (!path?.startsWith('/')) return fail();
      const uri = 'file://' + path;
      if (!(await isReadableReelMap(uri))) return fail();
      if (active) onReady({ uri, points: [] });
    }
    void prepareMap(url)
      .catch(fail)
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [url, onReady, attempt]);

  if (!failed || disabled) return null;
  return (
    <View style={styles.container}>
      <Text style={styles.hint}>{UI_STRINGS.REEL.MAP_ERROR}</Text>
      <TouchableOpacity
        testID='reel-map-retry'
        accessibilityRole='button'
        onPress={() => setAttempt((value) => value + 1)}>
        <Text style={styles.retry}>{UI_STRINGS.REEL.MAP_RETRY}</Text>
      </TouchableOpacity>
    </View>
  );
}
const styles = StyleSheet.create({
  container: { backgroundColor: palette.white, padding: 8 },
  hint: { color: palette.subText, fontSize: 12 },
  retry: { color: palette.primary, paddingVertical: 12, fontWeight: '600' },
});

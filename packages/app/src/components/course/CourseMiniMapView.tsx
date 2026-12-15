/**
 * @file CourseMiniMapView.tsx
 * @description 서버에서 받은 일차별 정적 지도와 로딩·실패 안내를 표시합니다.
 */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { CachedImage } from '../common/CachedImage';
import { Text } from '../common/Typography';
import { getCourseMapImageUrl } from '../../services/courseService';
import { palette } from '../../theme/colors';
import { COURSE_UI } from '../../constants/courseUiStrings';
import { UI_STRINGS } from '../../constants/strings';

export const COURSE_MAP_EXPANDED_HEIGHT = 168;
export const COURSE_MAP_COMPACT_HEIGHT = 128;

export interface CourseMiniMapViewProps {
  mapImageUrl: string | null;
  scale?: Animated.AnimatedInterpolation<number>;
}

/** Keep load state scoped to the selected day's URL, even after an earlier request fails. */
export function CourseMiniMapView({
  mapImageUrl,
  scale,
}: CourseMiniMapViewProps) {
  const uri = getCourseMapImageUrl(mapImageUrl);
  return (
    <View style={styles.card} testID='mini-map-card'>
      {uri ? (
        <MapImage key={uri} uri={uri} scale={scale} />
      ) : (
        <Text style={styles.message}>{COURSE_UI.MAP_ERROR}</Text>
      )}
    </View>
  );
}

function MapImage({
  uri,
  scale,
}: {
  uri: string;
  scale?: Animated.AnimatedInterpolation<number>;
}) {
  const scaleStyle = React.useMemo(
    () => ({ transform: [{ scale: scale ?? 1 }] }),
    [scale],
  );
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(
    'loading',
  );
  if (status === 'error') {
    return (
      <>
        <Text style={styles.message}>{COURSE_UI.MAP_ERROR}</Text>
        <Pressable
          accessibilityRole='button'
          onPress={() => setStatus('loading')}
          style={styles.retry}>
          <Text style={styles.retryText}>{COURSE_UI.RETRY}</Text>
        </Pressable>
      </>
    );
  }
  return (
    <>
      <Animated.View
        style={[styles.viewport, scaleStyle]}
        testID='course-map-viewport'>
        <CachedImage
          testID='course-map-image'
          accessible
          accessibilityLabel={COURSE_UI.MAP_LABEL}
          source={{ uri }}
          contentFit='contain'
          style={StyleSheet.absoluteFill}
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
        />
      </Animated.View>
      {status === 'loading' && (
        <ActivityIndicator
          accessibilityLabel={UI_STRINGS.COURSE_DETAIL.MAP_LOADING}
          color={palette.primary}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    height: COURSE_MAP_EXPANDED_HEIGHT,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: palette.softMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewport: {
    ...StyleSheet.absoluteFill,
    transformOrigin: 'center bottom',
  },
  message: { fontSize: 13, color: palette.subText },
  retry: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  retryText: { fontSize: 14, fontWeight: '600', color: palette.primary },
});

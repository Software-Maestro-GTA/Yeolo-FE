/**
 * @file CourseMiniMapView.tsx
 * @description 일차별 정적 지도에서 Google 지도 방문지를 열고 이미지 오류 시 재시도와 구간 링크를 제공합니다.
 */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ItineraryStop } from '@yeolo/common';
import { CachedImage } from '../common/CachedImage';
import { Text } from '../common/Typography';
import {
  getCourseDayMapLinks,
  getCourseDayPlaceListUrl,
  getCourseMapImageUrl,
  isDayMapStop,
} from '../../services/courseService';
import { palette } from '../../theme/colors';
import { COURSE_UI } from '../../constants/courseUiStrings';
import { UI_STRINGS } from '../../constants/strings';

export const COURSE_MAP_EXPANDED_HEIGHT = 168;
export const COURSE_MAP_COMPACT_HEIGHT = 128;
// 서버 정적 지도는 640×320의 2배 해상도다. 여백을 제외한 이미지 자체를 둥글게 자른다.
const MAP_ASPECT_RATIO = 2;

function openGoogleMaps(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert(COURSE_UI.MAP_ERROR));
}

export interface CourseMiniMapViewProps {
  mapImageUrl: string | null;
  scale?: Animated.AnimatedInterpolation<number>;
  stops?: readonly ItineraryStop[];
  refreshing?: boolean;
  /** Re-fetch detail first. Only retry this image when its URL is still current. */
  onRefresh?: () => Promise<boolean>;
}

/**
 * @param props The selected day's image, stops and refresh action.
 * @returns A static map, compact external links, or nothing for an empty day.
 */
export function CourseMiniMapView({
  mapImageUrl,
  ...props
}: CourseMiniMapViewProps) {
  const uri = getCourseMapImageUrl(mapImageUrl);
  if (!uri) {
    if (!props.stops?.some(isDayMapStop)) return null;
    return (
      <MapActions
        stops={props.stops}
        refreshing={props.refreshing}
        onRetry={props.onRefresh}
      />
    );
  }
  return (
    <View style={styles.card} testID='mini-map-card'>
      <MapImage key={uri} uri={uri} {...props} />
    </View>
  );
}

function MapActions({
  stops = [],
  refreshing,
  onRetry,
  imageFailed,
}: Pick<CourseMiniMapViewProps, 'stops' | 'refreshing'> & {
  onRetry?: () => void;
  imageFailed?: boolean;
}) {
  const links = getCourseDayMapLinks(stops);
  if (!links.length && !onRetry) return null;
  return (
    <View style={styles.actions}>
      {links.length > 0 && (
        <FlatList
          horizontal
          data={links}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => String(item.first)}
          contentContainerStyle={styles.links}
          renderItem={({ item }) => {
            const label =
              links.length === 1
                ? COURSE_UI.DAY_MAP_OPEN
                : COURSE_UI.DAY_MAP_SEGMENT(item.first, item.last);
            return (
              <Pressable
                accessibilityRole='link'
                accessibilityLabel={label}
                onPress={() => openGoogleMaps(item.url)}
                style={styles.link}>
                <Ionicons name='map-outline' size={18} color={palette.accent} />
                <Text style={styles.linkText}>{label}</Text>
              </Pressable>
            );
          }}
        />
      )}
      {onRetry && (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={
            imageFailed ? COURSE_UI.RETRY : COURSE_UI.MAP_REFRESH
          }
          disabled={refreshing}
          onPress={onRetry}
          style={styles.retry}>
          {refreshing ? (
            <ActivityIndicator color={palette.primary} />
          ) : imageFailed ? (
            <Text style={styles.retryText}>{COURSE_UI.RETRY}</Text>
          ) : (
            <Ionicons name='refresh' size={20} color={palette.subText} />
          )}
        </Pressable>
      )}
    </View>
  );
}

function MapImage({
  uri,
  scale,
  stops = [],
  refreshing,
  onRefresh,
}: Omit<CourseMiniMapViewProps, 'mapImageUrl'> & { uri: string }) {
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
        <MapActions
          imageFailed
          stops={stops}
          refreshing={refreshing}
          onRetry={async () => {
            if (!onRefresh || (await onRefresh())) setStatus('loading');
          }}
        />
      </>
    );
  }
  const placesUrl = getCourseDayPlaceListUrl(stops);
  return (
    <>
      <Animated.View
        style={[styles.viewport, scaleStyle]}
        testID='course-map-viewport'>
        <Pressable
          style={styles.mapFrame}
          disabled={!placesUrl}
          accessibilityRole={placesUrl ? 'link' : 'image'}
          accessibilityLabel={
            placesUrl ? COURSE_UI.DAY_PLACES_OPEN : COURSE_UI.MAP_LABEL
          }
          onPress={() => placesUrl && openGoogleMaps(placesUrl)}>
          <CachedImage
            testID='course-map-image'
            accessible={false}
            source={{ uri }}
            contentFit='contain'
            style={StyleSheet.absoluteFill}
            onLoad={() => setStatus('loaded')}
            onError={() => setStatus('error')}
          />
        </Pressable>
      </Animated.View>
      {status === 'loading' && (
        <ActivityIndicator
          pointerEvents='none'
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapFrame: {
    width: '100%',
    maxWidth: COURSE_MAP_EXPANDED_HEIGHT * MAP_ASPECT_RATIO,
    maxHeight: COURSE_MAP_EXPANDED_HEIGHT,
    aspectRatio: MAP_ASPECT_RATIO,
    borderRadius: 16,
    overflow: 'hidden',
  },
  message: { fontSize: 13, color: palette.subText },
  actions: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  links: { gap: 8 },
  link: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: palette.lightTeal,
    borderRadius: 16,
    paddingHorizontal: 14,
  },
  linkText: { fontSize: 14, fontWeight: '600', color: palette.deepNavy },
  retry: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  retryText: { fontSize: 14, fontWeight: '600', color: palette.primary },
});

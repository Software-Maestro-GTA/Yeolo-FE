/**
 * @file ItineraryTimelineItem.tsx
 * @description 일정의 장소 정보와 추천 이유·메모를 표시하고 장소 검색과 이전 장소에서 오는 길찾기를 제공합니다.
 */
import MemoSvg from '../../../assets/figma-v3/screen-media/memo.svg';
import ReasonSvg from '../../../assets/figma-v3/screen-media/reason.svg';
import SequenceCircleSvg from '../../../assets/images/figma-course/sequence-circle.svg';
import { Text } from '../common/Typography';
import React from 'react';
import {
  Image,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  getPlaceCategoryLabel,
  type ItineraryStop,
  type ItineraryPlace,
} from '@yeolo/common';
import { palette } from '../../theme/colors';
import { UI_STRINGS } from '../../constants';
import { COURSE_UI } from '../../constants/courseUiStrings';
import { FigmaAsset } from '../common/FigmaAsset';
import { getGoogleMapsUrl } from '../../services/courseService';

export interface ItineraryTimelineItemProps {
  stop: ItineraryStop;
  previousPlace?: ItineraryPlace;
}

/**
 * @param stop 현재 카드에 표시할 방문지
 * @param previousPlace 같은 일자의 직전 방문지. 첫 장소에는 전달하지 않습니다.
 * @returns 지도 핀과 가능한 경우 길찾기 링크가 있는 장소 카드
 */
export const ItineraryTimelineItem: React.FC<ItineraryTimelineItemProps> = ({
  stop,
  previousPlace,
}) => {
  const place = stop.place;
  const displayCategory = getPlaceCategoryLabel(place?.category);
  const placeName = place?.placeName?.trim() || COURSE_UI.UNKNOWN_PLACE;
  const reason = stop.reason?.trim();
  const memo = stop.memo?.trim();
  const distinctMemo = Boolean(memo && memo !== reason);
  const searchUrl = getGoogleMapsUrl([place]);
  const directionsUrl = previousPlace
    ? getGoogleMapsUrl([previousPlace, place])
    : null;

  const openMap = (url: string | null) => {
    if (!url) {
      Alert.alert(COURSE_UI.MAP_ERROR);
      return;
    }
    void Linking.openURL(url).catch(() => Alert.alert(COURSE_UI.MAP_ERROR));
  };

  return (
    <View style={styles.placeCard} testID='place-card'>
      <View style={styles.titleRow}>
        <Pressable
          style={styles.placeTitle}
          accessibilityRole='link'
          accessibilityLabel={`${placeName}, ${COURSE_UI.MAP_OPEN}`}
          onPress={() => openMap(searchUrl)}>
          <View style={styles.sequence}>
            <FigmaAsset
              source={SequenceCircleSvg}
              width={16}
              height={16}
              style={styles.sequenceCircle}
            />
            <Text style={styles.sequenceText}>{stop.sequence}</Text>
          </View>
          <Text style={styles.placeName}>{placeName}</Text>
        </Pressable>
        {directionsUrl && (
          <Pressable
            accessibilityRole='link'
            accessibilityLabel={COURSE_UI.DIRECTIONS_OPEN(
              previousPlace?.placeName?.trim() || COURSE_UI.UNKNOWN_PLACE,
              placeName,
            )}
            style={styles.mapButton}
            onPress={() => openMap(directionsUrl)}>
            <MaterialIcons
              name='directions'
              size={24}
              color={palette.primary}
            />
          </Pressable>
        )}
        <Pressable
          accessibilityRole='link'
          accessibilityLabel={COURSE_UI.MAP_OPEN}
          testID={`map-link-${stop.sequence}`}
          style={styles.mapButton}
          onPress={() => openMap(searchUrl)}>
          <Image
            source={require('../../../assets/images/figma-course/map-pin.png')}
            style={styles.mapIcon}
          />
        </Pressable>
      </View>
      <View style={styles.metadata}>
        {Boolean(displayCategory) && (
          <Text style={styles.metadataText}>{displayCategory}</Text>
        )}
        {Boolean(displayCategory) && <View style={styles.divider} />}
        <Text style={styles.metadataText}>
          {stop.stayMinutes}
          {COURSE_UI.MINUTES}
        </Text>
        <View style={styles.divider} />
        <Text style={styles.metadataText}>
          {stop.cost == null
            ? UI_STRINGS.COURSE_DETAIL.NO_INFO
            : `₩${stop.cost.toLocaleString()}`}
        </Text>
      </View>
      <View style={styles.tips}>
        {Boolean(reason) && (
          <View style={styles.tip}>
            <View style={styles.tipIcon}>
              <ReasonSvg />
            </View>
            <View style={styles.tipContent}>
              <Text selectable style={styles.tipText}>
                {reason}
              </Text>
            </View>
          </View>
        )}
        {distinctMemo && (
          <View style={styles.tip}>
            <View style={styles.tipIcon}>
              <MemoSvg />
            </View>
            <View style={styles.tipContent}>
              <Text selectable style={styles.tipText}>
                {memo}
              </Text>
            </View>
          </View>
        )}
        {!reason && !distinctMemo && (
          <View style={styles.tip}>
            <View style={styles.tipContent}>
              <Text style={styles.tipText}>
                {UI_STRINGS.COURSE_DETAIL.NO_INFO}
              </Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  placeCard: {
    backgroundColor: palette.white,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 10,
    marginBottom: 16,
    paddingBottom: 20,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginRight: -10 },
  placeTitle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 10,
  },
  sequence: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sequenceCircle: { position: 'absolute', top: 0, left: 0 },
  sequenceText: {
    color: palette.white,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 16,
    includeFontPadding: false,
  },
  placeName: {
    color: palette.deepNavy,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.6,
    flexShrink: 1,
  },
  mapButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapIcon: { width: 21, height: 21 },
  metadata: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  metadataText: { fontSize: 14, color: palette.subText, letterSpacing: -0.6 },
  divider: { width: 1, height: 12, backgroundColor: palette.gray300 },
  tips: { marginTop: 12, gap: 8 },
  tip: {
    minHeight: 52,
    backgroundColor: palette.gray100,
    borderRadius: 6,
    padding: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
  },
  tipIcon: { width: 18, height: 18, flexShrink: 0 },
  tipContent: { flex: 1, minWidth: 0 },
  tipText: {
    width: '100%',
    fontSize: 14,
    color: palette.deepNavy,
    lineHeight: 18,
    letterSpacing: -0.6,
  },
});

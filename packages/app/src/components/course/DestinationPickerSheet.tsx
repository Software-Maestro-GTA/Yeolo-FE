/**
 * @file DestinationPickerSheet.tsx
 * @description 선택 국가 위치에서 열리며 기기에 저장한 도시 즐겨찾기를 제공하는 여행지 선택 시트.
 */
import CloseSvg from '../../../assets/images/figma-course/close.svg';
import SearchSvg from '../../../assets/images/figma-course/search.svg';
import { useSheetEntrance } from '../../hooks/useSheetEntrance';
import { Text, TextInput } from '../common/Typography';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TouchableWithoutFeedback,
  useWindowDimensions,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { getAcceptLanguage, searchLocationsApi } from '@yeolo/common';
import { FigmaAsset } from '../common/FigmaAsset';
import { APP_CONFIG } from '../../constants';
import {
  COURSE_UI,
  COURSE_POPULAR_DESTINATIONS,
} from '../../constants/courseUiStrings';
import { palette, hexToRgba } from '../../theme/colors';
import {
  citiesQuery,
  countriesQuery,
} from '../../hooks/queries/locationQueries';
import { useDestinationFavorites } from '../../hooks/useDestinationFavorites';

const FAVORITES_CATEGORY = '__favorites__';
const destinationKey = ({ country, city }: { country: string; city: string }) =>
  JSON.stringify([country, city]);

interface DestinationPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (country: string, city: string) => void;
  onSelectFavorite?: (country: string, city: string) => void;
  initialCountry?: string;
}

const COUNTRY_MIN_HEIGHT = 58;

interface CountryRow {
  countryName: string;
  label?: string;
}

function Retry({ onPress }: { onPress: () => void }) {
  return (
    <View style={styles.feedback}>
      <Text style={styles.feedbackText}>{COURSE_UI.DESTINATION_ERROR}</Text>
      <Pressable
        accessibilityRole='button'
        onPress={onPress}
        style={styles.retry}>
        <Text style={styles.itemText}>{COURSE_UI.RETRY}</Text>
      </Pressable>
    </View>
  );
}

// 새 목록·화면 너비·글자 배율마다 새로 마운트해 이전 레이아웃 이벤트를 격리합니다.
const CountryList = memo(function CountryList({
  rows,
  country,
  select,
}: {
  rows: CountryRow[];
  country: string;
  select: (country: string) => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const insetStyle = StyleSheet.create({
    listContent: { paddingBottom: bottom + 16 },
  });
  // 보지 않은 행은 최소 높이로 가상화하고 줄바꿈으로 늘어난 실제 행만 보정합니다.
  const extraHeights = useRef(new Map<number, number>());
  const [initialIndex] = useState(() =>
    Math.max(
      0,
      rows.findIndex((row) => row.countryName === country),
    ),
  );
  return (
    <FlatList
      testID='destination-countries'
      contentContainerStyle={insetStyle.listContent}
      scrollIndicatorInsets={{ bottom }}
      data={rows}
      extraData={country}
      initialScrollIndex={initialIndex}
      getItemLayout={(_, index) => {
        let offset = index * COUNTRY_MIN_HEIGHT;
        for (const [row, extra] of extraHeights.current) {
          if (row < index) offset += extra;
        }
        return {
          index,
          length: COUNTRY_MIN_HEIGHT + (extraHeights.current.get(index) ?? 0),
          offset,
        };
      }}
      keyExtractor={(item) => item.countryName || 'popular'}
      keyboardShouldPersistTaps='handled'
      renderItem={({ item, index }) => (
        <Pressable
          testID={`destination-country-${item.countryName || 'popular'}`}
          style={[
            styles.countryRow,
            country === item.countryName && styles.selectedCountry,
          ]}
          onLayout={({ nativeEvent }) => {
            const extra = nativeEvent.layout.height - COUNTRY_MIN_HEIGHT;
            if (extra > 0) extraHeights.current.set(index, extra);
            else extraHeights.current.delete(index);
          }}
          accessibilityRole='button'
          accessibilityState={{ selected: country === item.countryName }}
          onPress={() => select(item.countryName)}>
          <Text style={styles.itemText}>{item.label ?? item.countryName}</Text>
        </Pressable>
      )}
    />
  );
});

/** Selects a curated or API-returned destination; stale searches never replace a newer query. */
export function DestinationPickerSheet({
  visible,
  onClose,
  onSelect,
  onSelectFavorite = onSelect,
  initialCountry = '',
}: DestinationPickerSheetProps) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const [sessionReady, setSessionReady] = useState(visible);
  const entranceStyle = useSheetEntrance(visible && sessionReady);
  const [country, setCountry] = useState(initialCountry);
  const [keyword, setKeyword] = useState('');
  const [submittedKeyword, setSubmittedKeyword] = useState('');
  const favorites = useDestinationFavorites(visible);
  const favoriteKeys = useMemo(
    () => new Set(favorites.favorites.map(destinationKey)),
    [favorites.favorites],
  );
  const isFavoritesCategory = country === FAVORITES_CATEGORY;
  const cityListRef = useRef<FlatList<{ country: string; city: string }>>(null);
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;
  useEffect(() => {
    setSessionReady(visible);
    if (visible) setCountry(initialCountry);
    setKeyword('');
    setSubmittedKeyword('');
  }, [visible, initialCountry]);
  const isSearching = Boolean(keyword.trim());
  const countries = useQuery({
    ...countriesQuery(apiUrl),
    enabled: visible,
    subscribed: visible,
  });
  const cities = useQuery({
    ...citiesQuery(apiUrl, country),
    subscribed: visible,
    enabled:
      visible &&
      sessionReady &&
      Boolean(country) &&
      !isFavoritesCategory &&
      !isSearching,
  });
  const search = useQuery({
    queryKey: [
      'destination-search',
      apiUrl,
      submittedKeyword,
      getAcceptLanguage(),
    ],
    queryFn: ({ signal }) =>
      searchLocationsApi(apiUrl, submittedKeyword, signal),
    enabled: visible && Boolean(submittedKeyword),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const submitSearch = () => {
    if (!isSearching || search.isFetching) return;
    Keyboard.dismiss();
    if (submittedKeyword) {
      void search.refetch();
    } else {
      setSubmittedKeyword(keyword.trim());
    }
  };
  const showingFavorites = isFavoritesCategory && !isSearching;
  const currentQuery = isSearching
    ? search
    : country && !showingFavorites
      ? cities
      : null;
  const isLoading = showingFavorites
    ? favorites.isLoading
    : currentQuery?.isLoading;
  const hasError = showingFavorites
    ? favorites.error === 'load'
    : currentQuery?.isError && !currentQuery.data;
  const countryRows = useMemo<CountryRow[]>(
    () => [
      { countryName: '', label: COURSE_UI.POPULAR },
      { countryName: FAVORITES_CATEGORY, label: COURSE_UI.FAVORITES },
      ...[...(countries.data?.data.countries ?? [])].sort((a, b) =>
        a.countryName.localeCompare(b.countryName, 'ko'),
      ),
    ],
    [countries.data?.data.countries],
  );
  // 응답 시각만 달라지는 백그라운드 갱신은 사용자가 탐색 중인 위치를 유지합니다.
  const countryKey = useMemo(() => JSON.stringify(countryRows), [countryRows]);
  const favoriteCities = showingFavorites ? favorites.favorites : null;
  const destinations = useMemo(
    () =>
      (isSearching
        ? (search.data?.data.results ?? []).flatMap((group) =>
            group.cities.map((city) => ({
              country: group.countryName,
              city: city.cityName,
            })),
          )
        : favoriteCities
          ? [...favoriteCities]
          : country
            ? (cities.data?.data.cities ?? []).map((city) => ({
                country,
                city: city.cityName,
              }))
            : [...COURSE_POPULAR_DESTINATIONS]
      ).sort(
        (a, b) =>
          a.city.localeCompare(b.city, 'ko') ||
          a.country.localeCompare(b.country, 'ko'),
      ),
    [isSearching, search.data, favoriteCities, country, cities.data],
  );
  const insetStyle = StyleSheet.create({
    listContent: { paddingBottom: insets.bottom + 16 },
  });
  const select = (destination: { country: string; city: string }) => {
    Keyboard.dismiss();
    const choose = showingFavorites ? onSelectFavorite : onSelect;
    choose(destination.country, destination.city);
    onClose();
  };
  const scrollToInitial = (initial: string) => {
    const choseong = [
      'ㄱ',
      'ㄲ',
      'ㄴ',
      'ㄷ',
      'ㄸ',
      'ㄹ',
      'ㅁ',
      'ㅂ',
      'ㅃ',
      'ㅅ',
      'ㅆ',
      'ㅇ',
      'ㅈ',
      'ㅉ',
      'ㅊ',
      'ㅋ',
      'ㅌ',
      'ㅍ',
      'ㅎ',
    ];
    const index = destinations.findIndex(({ city }) => {
      const code = city.charCodeAt(0) - 0xac00;
      return (
        code >= 0 &&
        code <= 11171 &&
        choseong[Math.floor(code / 588)] === initial
      );
    });
    if (index >= 0)
      cityListRef.current?.scrollToIndex({ index, animated: true });
  };
  return (
    <Modal
      visible={visible && sessionReady}
      transparent
      animationType='fade'
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          testID='destination-sheet-backdrop'
          accessibilityLabel={COURSE_UI.CLOSE}
        />
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <Animated.View
            style={[styles.sheet, entranceStyle]}
            testID='destination-sheet'>
            <View style={styles.header}>
              <Text style={styles.title}>{COURSE_UI.DESTINATION_TITLE}</Text>
              <Pressable
                onPress={onClose}
                accessibilityRole='button'
                accessibilityLabel={COURSE_UI.CLOSE}
                style={styles.iconButton}>
                <FigmaAsset source={CloseSvg} width={24} height={24} />
              </Pressable>
            </View>
            <View style={styles.searchField}>
              <Pressable
                testID='destination-search-submit'
                style={styles.iconButton}
                accessibilityRole='button'
                accessibilityLabel={COURSE_UI.DESTINATION_SEARCH_SUBMIT}
                disabled={!isSearching || search.isFetching}
                onPress={submitSearch}>
                <FigmaAsset
                  source={SearchSvg}
                  width={14.891}
                  height={16.9999}
                />
              </Pressable>
              <TextInput
                testID='destination-search'
                style={styles.searchInput}
                value={keyword}
                onChangeText={(text) => {
                  setKeyword(text);
                  setSubmittedKeyword('');
                }}
                maxLength={APP_CONFIG.LOCATION_KEYWORD_MAX_LENGTH}
                returnKeyType='search'
                onSubmitEditing={submitSearch}
                placeholder={COURSE_UI.DESTINATION_SEARCH}
                placeholderTextColor={palette.mutedText}
                accessibilityLabel={COURSE_UI.DESTINATION_SEARCH}
              />
            </View>
            {favorites.error &&
              (!showingFavorites || favorites.error === 'save') && (
                <View style={styles.favoriteFeedback}>
                  <Text style={styles.feedbackText} accessibilityRole='alert'>
                    {favorites.error === 'load'
                      ? COURSE_UI.FAVORITES_LOAD_ERROR
                      : COURSE_UI.FAVORITES_SAVE_ERROR}
                  </Text>
                  {favorites.error === 'load' && (
                    <Pressable
                      accessibilityRole='button'
                      onPress={favorites.reload}
                      style={styles.retry}>
                      <Text style={styles.itemText}>{COURSE_UI.RETRY}</Text>
                    </Pressable>
                  )}
                </View>
              )}
            <View style={styles.columns}>
              {!isSearching && (
                <View
                  testID='destination-country-pane'
                  style={styles.countryPane}>
                  {countries.isError && (
                    <Retry onPress={() => countries.refetch()} />
                  )}
                  {visible &&
                  sessionReady &&
                  (countries.data || countries.isError) ? (
                    <CountryList
                      key={`${width}:${fontScale}:${countryKey}`}
                      rows={countryRows}
                      country={country}
                      select={setCountry}
                    />
                  ) : (
                    <ActivityIndicator
                      style={styles.feedback}
                      color={palette.primary}
                    />
                  )}
                </View>
              )}
              <View style={styles.cityPane}>
                {currentQuery?.isRefetchError && (
                  <Retry onPress={() => currentQuery.refetch()} />
                )}
                {isSearching && !submittedKeyword ? (
                  <Text style={styles.feedbackText}>
                    {COURSE_UI.DESTINATION_SEARCH_HINT}
                  </Text>
                ) : isLoading ? (
                  <ActivityIndicator
                    style={styles.feedback}
                    color={palette.primary}
                  />
                ) : hasError ? (
                  <View style={styles.feedback}>
                    <Text style={styles.feedbackText}>
                      {showingFavorites
                        ? COURSE_UI.FAVORITES_LOAD_ERROR
                        : COURSE_UI.DESTINATION_ERROR}
                    </Text>
                    <Pressable
                      accessibilityRole='button'
                      onPress={() =>
                        showingFavorites
                          ? favorites.reload()
                          : currentQuery?.refetch()
                      }
                      style={styles.retry}>
                      <Text style={styles.itemText}>{COURSE_UI.RETRY}</Text>
                    </Pressable>
                  </View>
                ) : (
                  <FlatList
                    ref={cityListRef}
                    testID='destination-cities'
                    contentContainerStyle={insetStyle.listContent}
                    scrollIndicatorInsets={{ bottom: insets.bottom }}
                    data={destinations}
                    keyboardShouldPersistTaps='handled'
                    keyExtractor={destinationKey}
                    extraData={favorites}
                    getItemLayout={(_, index) => ({
                      length: 52,
                      offset: 52 * index,
                      index,
                    })}
                    ListEmptyComponent={
                      <Text style={styles.feedbackText}>
                        {showingFavorites
                          ? COURSE_UI.FAVORITES_EMPTY
                          : COURSE_UI.DESTINATION_EMPTY}
                      </Text>
                    }
                    renderItem={({ item }) => (
                      <View style={styles.cityRow}>
                        <Pressable
                          testID={`destination-favorite-${destinationKey(item)}`}
                          accessibilityRole='button'
                          accessibilityLabel={`${item.country} ${item.city} ${favoriteKeys.has(destinationKey(item)) ? COURSE_UI.FAVORITE_REMOVE : COURSE_UI.FAVORITE_ADD}`}
                          accessibilityState={{
                            selected: favoriteKeys.has(destinationKey(item)),
                          }}
                          disabled={
                            favorites.isLoading ||
                            favorites.isSaving ||
                            favorites.error === 'load'
                          }
                          style={styles.favoriteButton}
                          onPress={() => void favorites.toggle(item)}>
                          <Svg
                            width={16.168}
                            height={15.3766}
                            viewBox='0 0 16.168 15.3766'
                            accessible={false}
                            pointerEvents='none'>
                            <Path
                              d='M8.08398 0L10.8818 4.64908L16.168 5.87336L12.611 9.97092L13.0802 15.3766L8.08398 13.26L3.08781 15.3766L3.55695 9.97092L0 5.87336L5.28612 4.64908L8.08398 0Z'
                              fill={
                                favoriteKeys.has(destinationKey(item))
                                  ? palette.primary
                                  : palette.gray300
                              }
                            />
                          </Svg>
                        </Pressable>
                        <Pressable
                          testID={`destination-city-${item.city}`}
                          accessibilityRole='button'
                          accessibilityLabel={`${item.country} ${item.city}`}
                          style={styles.citySelectButton}
                          onPress={() => select(item)}>
                          <Text style={styles.itemText} numberOfLines={2}>
                            {isSearching || showingFavorites
                              ? `${item.country} · ${item.city}`
                              : item.city}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  />
                )}
                {!isSearching && destinations.length > 7 && (
                  <View style={styles.alphabet}>
                    {COURSE_UI.ALPHABET.map((initial) => (
                      <Pressable
                        key={initial}
                        accessibilityRole='button'
                        accessibilityLabel={`${initial} ${COURSE_UI.CITY_INITIAL}`}
                        onPress={() => scrollToInitial(initial)}
                        style={styles.alphabetButton}>
                        <Text style={styles.alphabetText}>{initial}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </Animated.View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: hexToRgba(palette.deepNavy, 0.6),
  },
  sheet: {
    height: '82%',
    backgroundColor: palette.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  header: {
    minHeight: 65,
    paddingLeft: 25,
    paddingRight: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 16, fontWeight: '600', color: palette.deepNavy },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchField: {
    marginHorizontal: 20,
    marginBottom: 20,
    minHeight: 54,
    borderRadius: 16,
    paddingLeft: 2,
    paddingRight: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.gray100,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: palette.deepNavy,
    paddingVertical: 16,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.gray200,
  },
  countryPane: { width: '41.5%', overflow: 'hidden' },
  countryRow: {
    minHeight: COUNTRY_MIN_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  selectedCountry: { backgroundColor: palette.gray100 },
  cityPane: { flex: 1, backgroundColor: palette.gray100 },
  cityRow: {
    height: 52,
    paddingLeft: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  favoriteButton: {
    width: 44,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  citySelectButton: {
    flex: 1,
    height: 52,
    paddingRight: 26,
    justifyContent: 'center',
  },
  favoriteFeedback: { paddingHorizontal: 20, paddingBottom: 12 },
  itemText: { fontSize: 16, color: palette.deepNavy, flexShrink: 1 },
  feedback: { padding: 20, gap: 12 },
  feedbackText: { color: palette.subText, fontSize: 14, padding: 12 },
  retry: { padding: 12, backgroundColor: palette.white, borderRadius: 12 },
  alphabet: {
    position: 'absolute',
    right: 0,
    top: 48,
    backgroundColor: palette.white,
    borderTopLeftRadius: 10,
    borderBottomLeftRadius: 10,
  },
  alphabetButton: {
    width: 28,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alphabetText: { fontSize: 14, color: palette.subText },
});

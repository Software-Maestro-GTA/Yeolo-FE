/**
 * @file useCourseCreateForm.ts
 * @description Custom hook for managing travel course creation form inputs, location search/selection (API-LOC-1~3), numeric budget and validated travel dates (API-COURSE-1).
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CourseCreateRequest, CountryItem, CityItem } from '@yeolo/common';
import {
  ApiError,
  DATE_REGEX,
  formatYYYYMMDD,
  calculateTotalDays,
  searchLocationsApi,
} from '@yeolo/common';
import { APP_CONFIG } from '../constants';
import { COURSE_POPULAR_DESTINATIONS } from '../constants/courseUiStrings';
import { citiesQuery, countriesQuery } from './queries/locationQueries';

export interface CountrySuggestionItem {
  countryId?: string;
  countryName: string;
  countryNameKo: string;
}

export interface CitySuggestionItem {
  cityId?: string;
  cityName: string;
  cityNameKo: string;
  countryName?: string;
  countryNameKo?: string;
}

function cityKey(city: string) {
  return city
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();
}

// 저장 당시와 표시 언어가 다르면 한글·영문을 모두 조회하는 BE에 최종 확인을 맡긴다.
function cityMissing(city: string, cities: CityItem[]) {
  if (!cities.length) return true;
  const key = cityKey(city);
  const korean = /[가-힣]/.test(key);
  const sameLanguage = cities.some(
    ({ cityName }) => /[가-힣]/.test(cityName) === korean,
  );
  return (
    sameLanguage && !cities.some(({ cityName }) => cityKey(cityName) === key)
  );
}

/**
 * @param onSubmit 확인된 여행지와 날짜, 예산을 전달받을 함수.
 * @returns 여행 조건 입력·선택 상태와 생성 가능 여부, 제출 함수.
 */
export function useCourseCreateForm(
  onSubmit?: (data: CourseCreateRequest) => void,
) {
  const [destinationCountry, setDestinationCountryState] = useState('');
  const [destinationCity, setDestinationCityState] = useState('');

  const [validatedCountry, setValidatedCountry] = useState<string | null>(null);
  const [selection, setSelection] = useState<{
    country: string;
    city: string;
    needsCheck: boolean;
  } | null>(null);

  const [countrySuggestions, setCountrySuggestions] = useState<
    CountrySuggestionItem[]
  >([]);
  const [citySuggestions, setCitySuggestions] = useState<CitySuggestionItem[]>(
    [],
  );

  const [availableCountries, setAvailableCountries] = useState<CountryItem[]>(
    [],
  );
  const [availableCities, setAvailableCities] = useState<CityItem[]>([]);

  const [showCountryDropdown, setShowCountryDropdown] = useState(false);
  const [showCityDropdown, setShowCityDropdown] = useState(false);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budget, setBudgetState] = useState<number>(
    APP_CONFIG.DEFAULT_COURSE_BUDGET,
  );
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;
  const queryClient = useQueryClient();

  useEffect(() => {
    void queryClient.prefetchQuery(countriesQuery(apiUrl));
  }, [apiUrl, queryClient]);

  const setBudget = useCallback((val: number) => {
    const clamped = Math.min(Math.max(Math.round(val), 500000), 10000000);
    setBudgetState(clamped);
  }, []);

  const loadCountries = useCallback(async () => {
    try {
      const res = await queryClient.fetchQuery(countriesQuery(apiUrl));
      if (res?.data?.countries) {
        setAvailableCountries(res.data.countries);
      }
    } catch {
      // Ignore errors in background country list fetch
    }
  }, [apiUrl, queryClient]);

  const loadCitiesForCountry = useCallback(
    async (countryName: string) => {
      if (!countryName.trim()) {
        setAvailableCities([]);
        return;
      }
      try {
        const res = await queryClient.fetchQuery(
          citiesQuery(apiUrl, countryName.trim()),
        );
        if (res?.data?.cities) {
          setAvailableCities(res.data.cities);
        }
      } catch {
        setAvailableCities([]);
      }
    },
    [apiUrl, queryClient],
  );

  const setDestinationCountry = (text: string) => {
    setDestinationCountryState(text);
    setCountrySuggestions([]);
    setCitySuggestions([]);
    if (validatedCountry !== text) {
      setValidatedCountry(null);
    }
    setDestinationCityState('');
    setSelection(null);
    setShowCountryDropdown(true);
    setShowCityDropdown(false);
  };

  const setDestinationCity = (text: string) => {
    setDestinationCityState(text);
    setCitySuggestions([]);
    setSelection(null);
    setShowCityDropdown(true);
    setShowCountryDropdown(false);
  };

  const locationRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    return () => locationRequest.current?.abort();
  }, [destinationCountry, destinationCity, validatedCountry, selection]);

  const searchDestination = async (field: 'country' | 'city') => {
    const country = destinationCountry.trim();
    const keyword = field === 'country' ? country : destinationCity.trim();
    if (!keyword || keyword.length > APP_CONFIG.LOCATION_KEYWORD_MAX_LENGTH)
      return;
    locationRequest.current?.abort();
    const controller = new AbortController();
    locationRequest.current = controller;
    const { signal } = controller;
    try {
      const { data } = await searchLocationsApi(apiUrl, keyword, signal);
      if (signal.aborted) return;
      if (field === 'country') {
        setCountrySuggestions(
          data.results.map(({ countryName }) => ({
            countryName,
            countryNameKo: countryName,
          })),
        );
      } else {
        setCitySuggestions(
          data.results
            .filter(({ countryName }) => !country || countryName === country)
            .flatMap(({ countryName, cities }) =>
              cities.map(({ cityName }) => ({
                cityName,
                cityNameKo: cityName,
                countryName,
                countryNameKo: countryName,
              })),
            ),
        );
      }
    } catch {
      if (signal.aborted) return;
      if (field === 'country') setCountrySuggestions([]);
      else setCitySuggestions([]);
    }
  };

  const handleSelectCountry = (country: CountrySuggestionItem) => {
    setDestinationCountryState(country.countryNameKo);
    setValidatedCountry(country.countryNameKo);
    setDestinationCityState('');
    setSelection(null);
    setCountrySuggestions([]);
    setShowCountryDropdown(false);
    void loadCitiesForCountry(country.countryNameKo);
  };

  const handleSelectListedDestination = (
    country: string,
    city: string,
    needsCheck = false,
  ) => {
    setDestinationCountryState(country);
    setValidatedCountry(country);
    setDestinationCityState(city);
    setSelection({ country, city, needsCheck });
    setCitySuggestions([]);
    setShowCountryDropdown(false);
    setShowCityDropdown(false);
  };

  const handleSelectCity = (city: CitySuggestionItem) => {
    const country = city.countryNameKo || city.countryName || validatedCountry;
    if (country) handleSelectListedDestination(country, city.cityNameKo);
  };

  const handleSelectPopularDestination = (country: string, city: string) => {
    const listed = COURSE_POPULAR_DESTINATIONS.some(
      (d) => d.country === country && d.city === city,
    );
    handleSelectListedDestination(country, city, !listed);
  };

  const handleStartDateChange = (text: string) => {
    setStartDate(formatYYYYMMDD(text));
  };

  const handleEndDateChange = (text: string) => {
    setEndDate(formatYYYYMMDD(text));
  };

  // 저장된 즐겨찾기와 취향 추천은 현재 목록에 없을 수 있다. 서버에서 직접 고른 쌍은 재조회하지 않는다.
  const savedCountry = selection?.needsCheck ? selection.country : null;
  const savedCities = useQuery({
    ...citiesQuery(apiUrl, savedCountry ?? ''),
    enabled: !!savedCountry,
  });
  const cities = savedCities.data?.data.cities;
  const unknownCountry =
    savedCities.error instanceof ApiError &&
    [400, 404].includes(savedCities.error.status);
  const destinationUnavailable = Boolean(
    savedCountry &&
    (unknownCountry || (cities && cityMissing(destinationCity, cities))),
  );
  const checkingDestination = Boolean(savedCountry && savedCities.isPending);
  const isDestinationValid =
    destinationCountry.trim().length > 0 &&
    destinationCity.trim().length > 0 &&
    selection?.country === destinationCountry.trim() &&
    selection.city === destinationCity.trim() &&
    !checkingDestination &&
    !destinationUnavailable;

  const isStartDateValid = !startDate || DATE_REGEX.test(startDate.trim());
  const isEndDateValid =
    !endDate ||
    DATE_REGEX.test(endDate.trim()) ||
    (/^\d+$/.test(endDate.trim()) && Number(endDate.trim()) > 0);

  const calculatedDays = calculateTotalDays(startDate, endDate);

  const isFormValid =
    isDestinationValid &&
    startDate.trim().length > 0 &&
    isStartDateValid &&
    endDate.trim().length > 0 &&
    isEndDateValid &&
    calculatedDays !== null &&
    calculatedDays > 0 &&
    calculatedDays < 30 &&
    budget >= 500000;

  const handleSubmit = () => {
    if (!isFormValid || !calculatedDays) return;

    const requestData: CourseCreateRequest = {
      destinationCountry: destinationCountry.trim(),
      destinationCity: destinationCity.trim(),
      startDate: startDate.trim(),
      totalDays: calculatedDays,
      budget,
    };

    onSubmit?.(requestData);
  };

  return {
    destinationCountry,
    setDestinationCountry,
    destinationCity,
    setDestinationCity,
    searchDestination,
    countrySuggestions,
    citySuggestions,
    availableCountries,
    availableCities,
    loadCountries,
    loadCitiesForCountry,
    showCountryDropdown,
    setShowCountryDropdown,
    showCityDropdown,
    setShowCityDropdown,
    handleSelectCountry,
    handleSelectCity,
    handleSelectListedDestination,
    handleSelectPopularDestination,
    destinationUnavailable,
    checkingDestination,
    startDate,
    endDate,
    budget,
    setBudget,
    handleStartDateChange,
    handleEndDateChange,
    isStartDateValid,
    isEndDateValid,
    isFormValid,
    handleSubmit,
  };
}
